from flask import Flask, request, jsonify
from flask_cors import CORS
import requests
import threading

app = Flask(__name__)

# Enable CORS for all routes
CORS(app, resources={r"/*": {"origins": "*"}}, supports_credentials=True, allow_headers=['Content-Type'])

@app.before_request
def handle_preflight():
    if request.method == "OPTIONS":
        response = jsonify({"ok": True})
        response.headers.add("Access-Control-Allow-Origin", "*")
        response.headers.add("Access-Control-Allow-Headers", "Content-Type")
        response.headers.add("Access-Control-Allow-Methods", "POST, OPTIONS, GET")
        return response, 200

@app.after_request
def add_headers(response):
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type"
    response.headers["Access-Control-Allow-Methods"] = "POST, OPTIONS, GET"
    response.headers["Access-Control-Max-Age"] = "3600"
    return response


OLLAMA_URL = "http://localhost:11434/api/chat"
MODEL = "gemma2:2b"


# 🔥 PRELOAD MODEL (Flask 3 compatible)
def preload_model():
    try:
        print("Preloading model...")
        requests.post("http://localhost:11434/api/generate", json={
            "model": MODEL,
            "prompt": "warmup",
            "stream": False
        }, timeout=60)
        print("Model ready.")
    except Exception as e:
        print("Preload skipped:", e)


# Run preload in background thread at startup
threading.Thread(target=preload_model).start()


# ---- AI ENDPOINT ----
@app.route("/ask", methods=["POST","OPTIONS"])
def ask():

    if request.method == "OPTIONS":
        return jsonify({"ok": True})

    try:
        data = request.get_json(force=True)
        prompt = data.get("prompt","")

        payload = {
            "model": MODEL,
            "messages": [
                {
                    "role": "system",
                    "content": "You are a fast educational assistant. "
                               "Answer clearly and concisely."
                },
                {"role": "user", "content": prompt}
            ],
            "stream": False,
            "options": {
                "temperature": 0.3,
                "num_predict": 256,
                "num_ctx": 1024,
                "top_p": 0.9
            }
        }

        r = requests.post(OLLAMA_URL, json=payload, timeout=120)

        if r.status_code != 200:
            print("OLLAMA BAD:", r.text)
            return jsonify({"reply":"Model loading... try again"})

        reply = r.json().get("message", {}).get("content", "Model waking up... ask again")

        return jsonify({"reply": reply})

    except Exception as e:
        print("AI ERROR:", e)
        return jsonify({"reply":"AI offline"})


@app.route("/health")
def health():
    return "ok"


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5050)


