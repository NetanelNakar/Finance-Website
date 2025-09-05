import os
os.environ["TF_CPP_MIN_LOG_LEVEL"] = "2"
import numpy as np
from lstm.training_data import create_input
from lstm.create_indicators import calculate_indicators
from lstm.save_preds import save_predictions
from tensorflow.keras.models import load_model # type: ignore
import pandas as pd
import sys
import os
from consts import training_files_lstm

def predict_main(ticker, num_preds) :
    #ticker = sys.argv[1]
    #num_preds = int(sys.argv[2])
    num_preds = int(num_preds)

    scale = 1000

    df = pd.read_csv(f'{training_files_lstm(ticker)}/{ticker}_24k.csv')
    df_with_indicators = calculate_indicators(df)

    create_input(df_with_indicators, ticker , num_preds, False)

    model = load_model(f"{training_files_lstm(ticker)}/model_{ticker}.keras", compile=False)
    X_test = np.load(f"{training_files_lstm(ticker)}/X_train_{ticker}.npy")


    y_pred = (model.predict(X_test, verbose=0)/ scale).reshape(-1)
    y_pred= [float(val) for val in y_pred]

    save_predictions(y_pred, ticker)
