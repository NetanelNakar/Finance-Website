import os
import sys
import pandas as pd
from pymongo import MongoClient
from pymongo.errors import ConnectionFailure
from datetime import datetime

# =================================================================
# 1. CONFIGURATION
# =================================================================
# --- Please adjust these values to match your setup ---

# MongoDB connection details
MONGO_URI = os.environ.get("CONNECTION_STRING", "mongodb://host.docker.internal:27017/")
DATABASE_NAME = os.environ.get("DATABASE_NAME", "crypto_predictions")

# List of stock symbols to process
STOCK_SYMBOLS = ["BTC", "ETH", "LTC"]

# --- NEW: Map collection prefixes to their training data directories ---
# This makes the script much cleaner and easier to manage.
# "prefix_": "directory_name_in_ModelServer"
COLLECTION_MAPPING = {
    "binary_": "btc",       # binary_BTC collection uses data from ModelServer/btc/...
    "pct_": "lstm"       # pct_BTC collection uses data from ModelServer/lstm/...
}

# --- NEW: Define a reliable project root path ---
# This assumes the script is in a 'scripts' folder at the project root.
PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))


# =================================================================
# 2. SCRIPT LOGIC
# =================================================================

def get_mongo_db():
    """Establishes a connection to MongoDB and returns the database object."""
    try:
        print(f"Connecting to MongoDB at {MONGO_URI}...")
        client = MongoClient(MONGO_URI)
        client.admin.command('ismaster') # A cheap command to verify connection
        print("Successfully connected to MongoDB.")
        db = client[DATABASE_NAME]
        return db
    except ConnectionFailure as e:
        print(f"Error: Could not connect to MongoDB: {e}", file=sys.stderr)
        sys.exit(1)

def get_latest_timestamp_from_csv(symbol: str, model_type_dir: str) -> pd.Timestamp | None:
    """
    Reads the relevant CSV for a symbol and returns the last timestamp.
    Returns None if the file doesn't exist or is empty.
    
    Args:
        symbol (str): The stock symbol (e.g., "BTC").
        model_type_dir (str): The directory for the model type (e.g., "btc" or "lstm").
    """
    # Construct the full, absolute path reliably
    training_files_folder = f"training_files_{symbol.upper()}"
    csv_filename = f'{symbol.upper()}_24k.csv'
    
    # Path is now: /path/to/project/ModelServer/<model_type_dir>/<training_files_folder>/<csv_filename>
    csv_path = os.path.join(PROJECT_ROOT, 'ModelServer', model_type_dir, training_files_folder, csv_filename)

    print(f"Searching for CSV at: {csv_path}")

    if not os.path.exists(csv_path):
        print(f"Warning: CSV file not found for {symbol} at the specified path. Skipping.")
        return None

    try:
        df = pd.read_csv(csv_path, parse_dates=["timestamp"])
        if df.empty:
            print(f"Warning: CSV file for {symbol} is empty. Skipping.")
            return None
        
        last_timestamp = df["timestamp"].iloc[-1]
        return last_timestamp
    except Exception as e:
        print(f"Error reading or parsing CSV for {symbol}: {e}", file=sys.stderr)
        return None

def clean_mongo_data():
    """
    Main function to orchestrate the cleaning process for all symbols and collections.
    """
    db = get_mongo_db()
    grand_total_deleted = 0

    # Iterate through the mapping to process each collection type
    for prefix, model_dir in COLLECTION_MAPPING.items():
        print(f"\n{'='*20} Processing Collection Type: '{prefix}*' {'='*20}")
        
        for symbol in STOCK_SYMBOLS:
            # Construct the full collection name, e.g., "binary_BTC"
            full_collection_name = f"{prefix}{symbol.upper()}"
            collection = db[full_collection_name]
            
            print(f"\n--- Cleaning Collection: '{full_collection_name}' for symbol: {symbol} ---")

            # 1. Get the cutoff timestamp from the correct CSV file
            latest_csv_timestamp = get_latest_timestamp_from_csv(symbol, model_dir)
            latest_csv_timestamp = latest_csv_timestamp.strftime("%Y-%m-%d %H:%M:%S")

            if latest_csv_timestamp is None:
                continue # Move to the next symbol if we couldn't get a timestamp

            print(f"Cutoff timestamp from CSV is: {latest_csv_timestamp}")

            if(latest_csv_timestamp == "2025-06-25 13:55:00"):
                print("We are good!!!!!!!!!!!!!!!")

            # 2. Define the query to delete documents newer than the cutoff
            # The documents in these collections might not have a 'symbol' field,
            # as the symbol is part of the collection name.
            query = {
                "timestamp": {"$gt": latest_csv_timestamp}
            }

            # 3. Perform the deletion
            try:
                count_to_delete = collection.count_documents(query)
                
                if count_to_delete == 0:
                    print(f"No documents found to delete in '{full_collection_name}'.")
                    continue

                print(f"Found {count_to_delete} documents in '{full_collection_name}' to delete...")
                
                delete_result = collection.delete_many(query)
                
                deleted_count = delete_result.deleted_count
                print(f"Successfully deleted {deleted_count} documents.")
                grand_total_deleted += deleted_count

            except Exception as e:
                print(f"An error occurred while deleting data for '{full_collection_name}': {e}", file=sys.stderr)

    print("\n\n--- Cleaning Complete ---")
    print(f"Grand total of documents deleted across all collections: {grand_total_deleted}")


if __name__ == "__main__":
    print("="*60)
    print("MongoDB Data Cleaning Script")
    print("This script will delete prediction data from your database that is")
    print("newer than the latest data in your local training CSV files.")
    print("="*60)
    
    #confirm = input("!! This is a DESTRUCTIVE operation. Are you sure you want to continue? (yes/no): ")
    
    #if confirm.lower() == 'yes':
    clean_mongo_data()
    #else:
    #    print("Operation cancelled by user.")