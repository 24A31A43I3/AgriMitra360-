import csv
import json
import os

DIS_CSV = os.path.join(os.path.dirname(__file__), '../../Plant-Disease-Detection-main/Flask Deployed App/disease_info.csv')
SUP_CSV = os.path.join(os.path.dirname(__file__), '../../Plant-Disease-Detection-main/Flask Deployed App/supplement_info.csv')
OUT_JSON = os.path.join(os.path.dirname(__file__), 'plant_disease_db.json')

with open(DIS_CSV, 'r', encoding='cp1252', errors='ignore') as f:
    dis_rows = list(csv.DictReader(f))

with open(SUP_CSV, 'r', encoding='cp1252', errors='ignore') as f:
    sup_rows = list(csv.DictReader(f))

db = []
for i, d in enumerate(dis_rows):
    s = sup_rows[i] if i < len(sup_rows) else {}
    
    # Parse crop and condition from disease_name (e.g. "Apple : Scab" -> crop: "Apple", disease: "Apple Scab")
    raw_name = d.get('disease_name', '').strip()
    parts = raw_name.split(' : ')
    crop = parts[0].strip() if len(parts) > 1 else 'General'
    condition = parts[1].strip() if len(parts) > 1 else raw_name
    
    is_healthy = 'healthy' in condition.toLowerCase() if hasattr(condition, 'toLowerCase') else 'healthy' in condition.lower()

    entry = {
        "index": int(d.get('index', i)),
        "crop": crop,
        "condition": condition,
        "diseaseName": raw_name,
        "description": d.get('description', '').strip(),
        "possibleSteps": d.get('Possible Steps', '').strip(),
        "imageUrl": d.get('image_url', '').strip(),
        "supplementName": s.get('supplement name', '').strip() if s else '',
        "supplementImage": s.get('supplement image', '').strip() if s else '',
        "buyLink": s.get('buy link', '').strip() if s else '',
        "isHealthy": is_healthy,
        "severity": "None (Healthy)" if is_healthy else ("Critical" if "virus" in condition.lower() or "rot" in condition.lower() else "Severe" if "blight" in condition.lower() or "rust" in condition.lower() else "Moderate")
    }
    db.append(entry)

with open(OUT_JSON, 'w', encoding='utf-8') as f:
    json.dump(db, f, indent=2, ensure_ascii=False)

print(f"Successfully generated plant_disease_db.json with {len(db)} classes!")
