import os

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
def training_files_xgBoost(symbol): 
    return os.path.join(BASE_DIR, 'xgBoost', f'training_files_{symbol.upper()}')
def training_files_lstm(symbol):
    return os.path.join(BASE_DIR, 'lstm', f'training_files_{symbol.upper()}')

STOCK_SYMBOLS = ["BTC", "ETH", "LTC"]

WORKFLOW_LOCK_TIMEOUT = 5 * 60 # 5 minutes in seconds
TRAINING_INTERVAL_IN_POINTS = 12  # 5 minutes of 5-min data
LOCK_RENEWAL_INTERVAL = 120  