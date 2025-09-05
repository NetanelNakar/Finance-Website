# lstm/update_preds.py

import redis
import time
from datetime import datetime, timedelta, timezone
# This function must return (count, latest_timestamp)
from lstm.get_current_data import update_csv_with_latest_hour as update_csv_with_latest_interval
from lstm.predict_main import predict_main
from lstm.train_main import train_main
from consts import TRAINING_INTERVAL_IN_POINTS, LOCK_RENEWAL_INTERVAL, WORKFLOW_LOCK_TIMEOUT

def update_lstm(symbol, redis_client):
    """
    Catches up for a single symbol, using a persistent Redis counter and passing
    the correct new interval count to its unique train_main function.
    """
    print(f"Running update for lstm model on {symbol}...")

    last_renew = time.monotonic()
    workflow_lock_key = f'lock:workflow:{symbol}'

    total_new_intervals_this_run = 0
    latest_processed_timestamp = None

    # Define unique Redis keys for this model's state
    processed_intervals_key = f'intervals_processed:lstm:{symbol}'

    while True:
        now = time.monotonic()

        # WATCHDOG: Renew the main workflow lock
        if now - last_renew >= LOCK_RENEWAL_INTERVAL:
            try:
                print(f"WATCHDOG for {symbol} (lstm): Renewing lock '{workflow_lock_key}' for another {WORKFLOW_LOCK_TIMEOUT} seconds.")
                # Use xx=True to only renew if it still exists
                if not redis_client.set(workflow_lock_key, "worker-alive", ex=WORKFLOW_LOCK_TIMEOUT, xx=True):
                    print(f"WATCHDOG for {symbol} (lstm): FAILED to renew lock. It may have expired. Stopping worker.")
                    break 
                last_renew = now
            except Exception as e:
                print(f"WATCHDOG for {symbol} (lstm): Error renewing lock: {e}")
                break 

        num_new, new_timestamp = update_csv_with_latest_interval(symbol)

        if num_new <= 0:
            print(f"No more new data for {symbol}. lstm model is up-to-date.")
            break

        if new_timestamp:
            latest_processed_timestamp = new_timestamp

        print(f"Fetched {num_new} new 5-min interval(s) for {symbol} (PCT). Making predictions...")
        predict_main(symbol, num_new)
        total_new_intervals_this_run += num_new

        # Atomically increment the persistent counter
        intervals_since_last_train = redis_client.incrby(processed_intervals_key, num_new)

        # Check if we've accumulated enough new data
        if intervals_since_last_train >= TRAINING_INTERVAL_IN_POINTS:
            # Check if the data we just processed is "current". We define "current" as
            # being within the last 5 minutes of the present time.
            is_data_current = False
            if latest_processed_timestamp:
                # mock_time_str = "2025-08-20 22:00:00"
                # mock_current_time = datetime.strptime(mock_time_str, "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc)
                # time_difference = mock_current_time - latest_processed_timestamp
                time_difference = datetime.now(timezone.utc) - latest_processed_timestamp
                if time_difference <= timedelta(minutes=5):
                    is_data_current = True

            # ONLY train inline if conditions are met AND the data is historical.
            if not is_data_current:
                print(f"--- Conditions met (Count: {intervals_since_last_train}). Triggering training for lstm:{symbol}. ---")
                print(f"--- Passing `num_new` of {total_new_intervals_this_run} to train_main for PCT. ---")
                train_main(symbol, total_new_intervals_this_run)
                
                redis_client.set(processed_intervals_key, 0)
            else:
                # If data is current, DO NOT train. Let the counter remain high,
                # so the final offline Celery task knows it needs to run.
                print(f"--- Data is current for lstm:{symbol}. Deferring final training to offline workflow. ---")

    print(f"Finished this run. Processed a total of {total_new_intervals_this_run} new intervals for lstm:{symbol}.")
    return total_new_intervals_this_run