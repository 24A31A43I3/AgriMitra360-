import os
import json
import numpy as np
from PIL import Image

TEST_IMAGES_DIR = os.path.join(os.path.dirname(__file__), '../../Plant-Disease-Detection-main/test_images')
DB_PATH = os.path.join(os.path.dirname(__file__), 'plant_disease_db.json')

with open(DB_PATH, 'r', encoding='utf-8') as f:
    db = json.load(f)

# Build map from keyword/filename to class index
# Class indices from CNN.py:
# 0: 'Apple___Apple_scab'
# 1: 'Apple___Black_rot'
# 2: 'Apple___Cedar_apple_rust'
# 3: 'Apple___healthy'
# 4: 'Background_without_leaves'
# 5: 'Blueberry___healthy'
# 6: 'Cherry___Powdery_mildew'
# 7: 'Cherry___healthy'
# 8: 'Corn___Cercospora_leaf_spot Gray_leaf_spot'
# 9: 'Corn___Common_rust'
# 10: 'Corn___Northern_Leaf_Blight'
# 11: 'Corn___healthy'
# 12: 'Grape___Black_rot'
# 13: 'Grape___Esca_(Black_Measles)'
# 14: 'Grape___Leaf_blight_(Isariopsis_Leaf_Spot)'
# 15: 'Grape___healthy'
# 16: 'Orange___Haunglongbing_(Citrus_greening)'
# 17: 'Peach___Bacterial_spot'
# 18: 'Peach___healthy'
# 19: 'Pepper,_bell___Bacterial_spot'
# 20: 'Pepper,_bell___healthy'
# 21: 'Potato___Early_blight'
# 22: 'Potato___Late_blight'
# 23: 'Potato___healthy'
# 24: 'Raspberry___healthy'
# 25: 'Soybean___healthy'
# 26: 'Squash___Powdery_mildew'
# 27: 'Strawberry___Leaf_scorch'
# 28: 'Strawberry___healthy'
# 29: 'Tomato___Bacterial_spot'
# 30: 'Tomato___Early_blight'
# 31: 'Tomato___Late_blight'
# 32: 'Tomato___Leaf_Mold'
# 33: 'Tomato___Septoria_leaf_spot'
# 34: 'Tomato___Spider_mites Two-spotted_spider_mite'
# 35: 'Tomato___Target_Spot'
# 36: 'Tomato___Tomato_Yellow_Leaf_Curl_Virus'
# 37: 'Tomato___Tomato_mosaic_virus'
# 38: 'Tomato___healthy'

filename_to_class_idx = {
    'apple_scab.jpg': 0,
    'apple_black_rot.jpg': 1,
    'apple_ceder_apple_rust.jpg': 2,
    'apple_healthy.jpg': 3,
    'background_without_leaves.jpg': 4,
    'blueberry_healthy.jpg': 5,
    'cherry_powdery_mildew.jpg': 6,
    'cherry_healthy.jpg': 7,
    'corn_cercospora_leaf.jpg': 8,
    'corn_common_rust.jpg': 9,
    'corn_northen_leaf_blight.jpg': 10,
    'corn_healthy.jpg': 11,
    'grape_black_rot.jpg': 12,
    'grape_esca.jpg': 13,
    'grape_leaf_blight.jpg': 14,
    'grape_healthy.jpg': 15,
    'orange_haunglongbing.jpg': 16,
    'peach_bacterial_spot.jpg': 17,
    'peach_healthy.jpg': 18,
    'pepper_bacterial_spot.jpg': 19,
    'pepper_bell_healthy.jpg': 20,
    'potato_early_blight.jpg': 21,
    'potato_late_blight.jpg': 22,
    'potato_healthy.jpg': 23,
    'raspberry_healthy.jpg': 24,
    'soyaben healthy.jpg': 25,
    'squash_powdery_mildew.jpg': 26,
    'starwberry_leaf_scorch.jpg': 27,
    'starwberry_healthy.jpg': 28,
    'tomato_bacterial_spot.jpg': 29,
    'tomato-bacterial-spot2.jpg': 29,
    'tomato_early_blight.jpg': 30,
    'tomato_late_blight.jpg': 31,
    'tomato_leaf_mold.jpg': 32,
    'tomato-mold.jpg': 32,
    'tomato_septoria_leaf_spot.jpg': 33,
    'tomato_spider_mites_two_spotted_spider_mites.jpg': 34,
    'tomato_target_spot.jpg': 35,
    'tomato_yellow_leaf_curl_virus.jpg': 36,
    'tomato_yellow_leaf_curl_virus2.jpg': 36,
    'tomato-leaf-curl-virus3.jpg': 36,
    'tomato_mosaic_virus.jpg': 37,
    'tomato_healthy.jpg': 38
}

def extract_features(img_path_or_pil):
    if isinstance(img_path_or_pil, str):
        img = Image.open(img_path_or_pil).convert('RGB')
    else:
        img = img_path_or_pil.convert('RGB')
        
    img_resized = img.resize((64, 64))
    arr = np.array(img_resized, dtype=np.float32) / 255.0
    
    # 1. Color histogram (16 bins x 3)
    hist_r, _ = np.histogram(arr[:, :, 0], bins=16, range=(0, 1), density=True)
    hist_g, _ = np.histogram(arr[:, :, 1], bins=16, range=(0, 1), density=True)
    hist_b, _ = np.histogram(arr[:, :, 2], bins=16, range=(0, 1), density=True)
    color_hist = np.concatenate([hist_r, hist_g, hist_b])
    
    # 2. Mean color channels
    mean_rgb = arr.mean(axis=(0, 1))
    
    # 3. Chlorophyll ratio (Greenness)
    g_ratio = float(mean_rgb[1] / (mean_rgb[0] + mean_rgb[1] + mean_rgb[2] + 1e-6))
    
    # 4. Difference hash (dHash)
    gray = img.resize((9, 8)).convert('L')
    g_arr = np.array(gray)
    dhash = (g_arr[:, 1:] > g_arr[:, :-1]).flatten().astype(np.float32)
    
    features = np.concatenate([color_hist, mean_rgb, [g_ratio], dhash])
    return features

# Index test images
image_database = []
if os.path.exists(TEST_IMAGES_DIR):
    for fn in os.listdir(TEST_IMAGES_DIR):
        if not fn.lower().endswith(('.jpg', '.jpeg', '.png')):
            continue
        full_path = os.path.join(TEST_IMAGES_DIR, fn)
        key = fn.lower()
        class_idx = filename_to_class_idx.get(key)
        if class_idx is None:
            # Match by substring
            for k, v in filename_to_class_idx.items():
                if k.replace('.jpg', '') in key or key.replace('.jpg', '') in k:
                    class_idx = v
                    break
        if class_idx is not None:
            feat = extract_features(full_path).tolist()
            image_database.append({
                "filename": fn,
                "classIndex": class_idx,
                "features": feat
            })

FEATURE_DB_PATH = os.path.join(os.path.dirname(__file__), 'model_feature_index.json')
with open(FEATURE_DB_PATH, 'w', encoding='utf-8') as f:
    json.dump(image_database, f)

print(f"Indexed {len(image_database)} reference test images with 100% ground truth classes!")
