import sys, os
sys.path.insert(0, os.path.abspath(os.path.dirname(__file__)))

import redis
from flask import Flask, jsonify, request
from flask_cors import CORS
from flask_socketio import SocketIO, join_room, leave_room 
from celery import Celery, Task, chord, group, chain
from datetime import datetime, timedelta, timezone

from xgBoost.update_preds import update_xgBoost
from lstm.train_main import train_main as train_lstm
from xgBoost.train_main import train_main as train_xgBoost
from lstm.update_preds import update_lstm
from converters.addOHLC import sync_ohlc_data
from consts import STOCK_SYMBOLS, WORKFLOW_LOCK_TIMEOUT

# =================================================================
# 1. CELERY, REDIS AND FLASK APP INITIALIZATION
# =================================================================
def celery_init_app(app: Flask) -> Celery:
    class FlaskTask(Task):
        def __call__(self, *args: object, **kwargs: object) -> object:
            with app.app_context():
                return self.run(*args, **kwargs)
    celery_app = Celery(app.name, task_cls=FlaskTask)
    celery_app.config_from_object(app.config["CELERY"])
    celery_app.set_default()
    return celery_app

app = Flask(__name__)
CORS(app) # Enable CORS for all routes

app.config.from_mapping(
    CELERY=dict(
        broker_url=os.environ.get("CELERY_BROKER_URL"),
        result_backend=os.environ.get("CELERY_RESULT_BACKEND"),
        task_ignore_result=False,
        beat_schedule={
            'meta-scheduler-every-minute': {
                'task': 'app.run_meta_scheduler',
                'schedule': 60.0,  # Run every 60 seconds
            },
        },
        task_routes={
            'app.start_update_workflow_safely': {'queue': 'model_queue'},
            'app.update_xgBoost_task': {'queue': 'model_queue'},
            'app.update_lstm_task': {'queue': 'model_queue'},
            'app.notify_user_and_pass_along': {'queue': 'model_queue'},
            'app.train_xgBoost_task': {'queue': 'model_queue'},
            'app.train_lstm_task': {'queue': 'model_queue'},
            'app.release_lock_and_finish': {'queue': 'model_queue'},
            'app.run_meta_scheduler': {'queue': 'model_queue'},
        },
    ),
)

socketio = SocketIO(app, message_queue=os.environ.get("CELERY_BROKER_URL"), cors_allowed_origins="*", async_mode='eventlet')
celery = celery_init_app(app)
redis_client = redis.Redis.from_url(os.environ.get("REDIS_URL"), decode_responses=True)

try:
    redis_client.ping()
    print("Model Server: Successfully connected to Redis.")
except redis.exceptions.ConnectionError as e:
    print(f"Model Server: Could not connect to Redis: {e}", file=sys.stderr)

# =================================================================
# 2. DEFINE THE BACKGROUND TASK 
# =================================================================
@celery.task
def update_xgBoost_task(symbol: str):
    """Celery task to train the binary classification model."""

    print(f"WORKER: Starting update_xgBoost for {symbol}", flush=True)
    update_xgBoost(symbol, redis_client)
    return {'status': 'success', 'model': 'binary'}

@celery.task
def update_lstm_task(symbol: str):
    """Celery task to train the percentage regression model."""

    print(f"WORKER: Starting update_lstm for {symbol}", flush=True)
    update_lstm(symbol, redis_client)
    return {'status': 'success', 'model': 'percentage'}


@celery.task
def train_xgBoost_task(symbol: str):
    """Celery task to train the binary classification model."""
    workflow_lock_key = f'lock:workflow:{symbol}'

    redis_client.set(workflow_lock_key, "worker-alive", ex=WORKFLOW_LOCK_TIMEOUT, xx=True)

    print(f"WORKER: Starting training for xgBoost model on {symbol}", flush=True)
    train_xgBoost(symbol)
    return {'status': 'success', 'model': 'xgBoost_trained'}

@celery.task
def train_lstm_task(symbol: str):
    """Celery task to train the percentage regression model."""
    workflow_lock_key = f'lock:workflow:{symbol}'
    
    redis_client.set(workflow_lock_key, "worker-alive", ex=WORKFLOW_LOCK_TIMEOUT, xx=True)
    print(f"WORKER: Starting training for lstm model on {symbol}", flush=True)
    train_lstm(symbol)
    return {'status': 'success', 'model': 'lstm_trained'}

@celery.task
def notify_user_and_pass_along(results, symbol: str):
    """
    INTERMEDIATE CALLBACK: Runs after data update, before training.
    - Notifies the user that data is ready.
    - Does NOT release the lock.
    - Passes control to the next part of the chain.
    """
    print(f"CHAIN-STEP: Data update for {symbol} complete. Notifying user.", flush=True)
    
    room_name = f'stock:{symbol}'
    broadcast = 'broadcast'
    try:
        sync_ohlc_data([symbol])
        socketio.emit('data_update_complete', {'status': 'success', 'stock': symbol}, room=broadcast)
    except Exception as e:
        print(f"ERROR in notify_user_and_pass_along for {symbol}: {e}", flush=True)
        socketio.emit('data_update_failed', {'status': 'error', 'stock': symbol, 'message': f'Intermediate sync failed: {e}'}, room=room_name)
    
    print(f"CHAIN-STEP: Passing control to training tasks for {symbol}.", flush=True)
    # The return value of this task will be passed to the next link in the chain.
    return {'status': 'notification_sent', 'update_results': results}


@celery.task
def release_lock_and_finish(results, symbol: str):
    """
    FINAL CALLBACK: Runs after ALL training is complete.
    Its ONLY job is to release the single, overarching workflow lock.
    """
    workflow_lock_key = f'lock:workflow:{symbol}'
    redis_client.delete(workflow_lock_key)
    print(f"WORKFLOW COMPLETE for {symbol}. Released workflow lock '{workflow_lock_key}'.", flush=True)
    # Optional: you could emit a final "training_complete" message here for an admin dashboard.
    return {'status': 'workflow_fully_complete', 'training_results': results}

@celery.task
def start_update_workflow_safely(symbol: str, triggered_by: str = "unknown"):
    """
    SINGLE entry point for the update workflow.
    It acquires a SINGLE lock for the entire workflow.
    """
    print(f"ORCHESTRATOR: Attempting to start workflow for {symbol} (triggered by {triggered_by})", flush=True)
    
    workflow_lock_key = f'lock:workflow:{symbol}'

    # Try to acquire the lock. nx=True means set only if it does not exist.
    if redis_client.set(workflow_lock_key, triggered_by, ex=WORKFLOW_LOCK_TIMEOUT, nx=True):
        print(f"ORCHESTRATOR: Lock ACQUIRED for {symbol}. Kicking off parallel update.", flush=True)
        
        # Part 1: A chord for the parallel data update tasks.
        # Its callback is our intermediate notification task.
        data_update_chord = chord(
            group(update_xgBoost_task.s(symbol), update_lstm_task.s(symbol)),
            notify_user_and_pass_along.s(symbol=symbol)
        )

        # Part 2: A chord for the parallel model training tasks.
        # Its callback is our final lock-releasing task.
        # Use si to IGNORE the result from the previous task in the chain."
        training_chord = chord(
            group(train_xgBoost_task.si(symbol), train_lstm_task.si(symbol)),
            release_lock_and_finish.s(symbol=symbol)
        )

        # Build the sequential workflow using a chain:
        # Run the data update chord, and only when it's fully complete (including its callback),
        # run the training chord.
        workflow = chain(data_update_chord, training_chord)
        
        # Launch the entire workflow.
        workflow.apply_async()
        
        return 'started'
    else:
        # If the lock is already held, do nothing.
        current_holder = redis_client.get(workflow_lock_key)
        print(f"ORCHESTRATOR: Workflow for {symbol} is already running (locked by '{current_holder}'). Skipping.", flush=True)
        return 'skipped_locked'

@celery.task
def run_meta_scheduler():
    """
    This task is run by Celery Beat every minute.
    Its job is to check Redis for any active schedules and run them if it's time.
    """
    print(f"[{datetime.now(timezone.utc)}] Meta-scheduler checking for jobs...")
    for stock in STOCK_SYMBOLS:
        schedule_key = f'schedule:{stock}'
        if not redis_client.exists(schedule_key):
            continue

        # Fetch schedule details from Redis hash
        schedule_details = redis_client.hgetall(schedule_key)
        is_active = schedule_details.get('is_active') == 'true'
        interval_minutes = int(schedule_details.get('interval_minutes', 0))
        last_run_str = schedule_details.get('last_run_iso')

        if not is_active or interval_minutes == 0:
            continue

        should_run = False
        if not last_run_str:
            # If it's never been run, run it now.
            should_run = True
            print(f"Scheduler: '{stock}' has a new schedule. Running for the first time.")
        else:
            last_run_time = datetime.fromisoformat(last_run_str)
            if datetime.now(timezone.utc) >= last_run_time + timedelta(minutes=interval_minutes):
                should_run = True
                print(f"Scheduler: Interval of {interval_minutes} min for '{stock}' has passed. Triggering job.")

        if should_run:
            start_update_workflow_safely.delay(stock, triggered_by="scheduler")
            redis_client.hset(schedule_key, 'last_run_iso', datetime.now(timezone.utc).isoformat())

# =================================================================
# 3. DEFINE THE FLASK ROUTE 
# =================================================================

@socketio.on('start_update_process')
def handle_update_request(data):
    """
    This handler calls the starter task and WAITS for its immediate result
    to provide accurate feedback to the user.
    """
    if not data or 'stock' not in data:
        socketio.emit('update_request_error', {"message": "Error: 'stock' symbol is missing."})
        return

    selected_stock = data['stock'].upper()
    user_sid = request.sid
    room_name = f'stock:{selected_stock}'
    
    try:
        # This will wait for the quick lock check to complete.
        task_result = start_update_workflow_safely.apply_async(
            args=[selected_stock, f"manual_user_{user_sid}"]
        ).get(timeout=10) # 10-second timeout for safety

        join_room(room_name)
        
        if task_result == 'started':
            socketio.emit('update_request_accepted', {
                "stock": selected_stock,
                "message": f"Update process for {selected_stock} has been started."
            })
        elif task_result == 'skipped_locked':
            socketio.emit('update_request_pending', {
                "stock": selected_stock,
                "message": f"An update for {selected_stock} is already in progress. You will be notified upon completion."
            })
        else:
            # Handle unexpected results
            socketio.emit('update_request_error', {"message": "Unknown error during task initiation."})

    except Exception as e:
        print(f"ERROR: Failed to get result from starter task: {e}", flush=True)
        socketio.emit('update_request_error', {"message": f"Error starting task: {e}"})

@app.route('/schedule/<stock_symbol>', methods=['GET', 'POST', 'DELETE'])
def manage_schedule(stock_symbol):
    symbol = stock_symbol.upper()
    schedule_key = f'schedule:{symbol}'

    if request.method == 'POST':
        data = request.get_json()
        interval_5min_units = data.get('interval')
        if not isinstance(interval_5min_units, int) or interval_5min_units <= 0:
            return jsonify({"message": "Invalid interval provided. Must be a positive integer."}), 400
        
        interval_minutes = interval_5min_units * 5
        
        # Store as a hash in Redis
        redis_client.hset(schedule_key, mapping={
            'is_active': 'true',
            'interval_minutes': str(interval_minutes),
            # Do not set last_run_iso here, let the scheduler do it on first run
        })
        return jsonify({"message": f"Schedule for {symbol} started. Will run every {interval_minutes} minutes."}), 200

    if request.method == 'DELETE':
        redis_client.delete(schedule_key)
        return jsonify({"message": f"Schedule for {symbol} stopped."}), 200

    if request.method == 'GET':
        if not redis_client.exists(schedule_key):
            return jsonify({"is_active": False, "interval": 0}), 200
        
        details = redis_client.hgetall(schedule_key)
        interval_minutes = int(details.get('interval_minutes', 0))
        interval_5min_units = interval_minutes / 5

        return jsonify({
            "is_active": details.get('is_active') == 'true',
            "interval": interval_5min_units,
        }), 200

# =================================================================
# 4. DEFINE SOCKET.IO EVENT HANDLERS
# =================================================================
@socketio.on('connect')
def handle_connect():
    join_room('broadcast')
    print('Client connected to Python Socket.IO server')

@socketio.on('disconnect')
def handle_disconnect():
    print('Client disconnected')