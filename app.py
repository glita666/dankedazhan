import os
import shutil
from flask import Flask, render_template, send_from_directory

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(BASE_DIR, 'static')
IMAGES_DIR = os.path.join(STATIC_DIR, 'images')
SOURCE_BG = os.path.join(BASE_DIR, 'ditu.jpg')
TARGET_BG = os.path.join(IMAGES_DIR, 'ditu.jpg')

# Ensure static/images exists and the background image is available there.
os.makedirs(IMAGES_DIR, exist_ok=True)
if os.path.exists(SOURCE_BG):
    shutil.copy2(SOURCE_BG, TARGET_BG)

app = Flask(__name__, static_folder=STATIC_DIR, template_folder='templates')


@app.after_request
def set_cache_headers(response):
    response.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
    response.headers['Pragma'] = 'no-cache'
    response.headers['Expires'] = '0'
    return response


@app.route('/')
def index():
    return render_template('index.html')


@app.route('/static/<path:filename>')
def serve_static(filename):
    return send_from_directory(app.static_folder, filename)


@app.route('/api/score', methods=['GET', 'POST'])
def score():
    # Placeholder endpoint for high-score features.
    if __import__('flask').request.method == 'POST':
        return {'status': 'ok'}
    return {'high_score': 0}


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000, debug=False)
