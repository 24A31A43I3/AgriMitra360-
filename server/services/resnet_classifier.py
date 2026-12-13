"""
Adapted from https://github.com/shatini/crop-disease-detection-ai
ResNet18 / MobileNetV2 / EfficientNet-B0 38-class PlantVillage inference module.
Activates automatically when server/services/best_model.pth is present.
"""

import os
import sys
import json
import base64
import io
import importlib

CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
CHECKPOINT_PATH = os.path.join(CURRENT_DIR, "best_model.pth")

IMG_SIZE = 224
NUM_CLASSES = 38
IMAGENET_MEAN = [0.485, 0.456, 0.406]
IMAGENET_STD = [0.229, 0.224, 0.225]


def build_model(arch: str, num_classes: int):
    nn = importlib.import_module("torch.nn")
    models = importlib.import_module("torchvision.models")

    if arch == "resnet18":
        model = models.resnet18(weights=None)
        model.fc = nn.Linear(model.fc.in_features, num_classes)
    elif arch == "resnet34":
        model = models.resnet34(weights=None)
        model.fc = nn.Linear(model.fc.in_features, num_classes)
    elif arch == "efficientnet_b0":
        model = models.efficientnet_b0(weights=None)
        model.classifier[1] = nn.Linear(model.classifier[1].in_features, num_classes)
    elif arch == "mobilenet_v2":
        model = models.mobilenet_v2(weights=None)
        model.classifier[1] = nn.Linear(model.classifier[1].in_features, num_classes)
    else:
        raise ValueError(f"Unknown architecture: {arch}")
    return model


def load_pil_image(image_input: str):
    from PIL import Image
    import urllib.request

    src = (image_input or "").strip()
    if src.startswith("data:image") and "," in src:
        b64 = src.split(",", 1)[1]
        return Image.open(io.BytesIO(base64.b64decode(b64))).convert("RGB")
    if src.startswith(("http://", "https://")):
        req = urllib.request.Request(src, headers={"User-Agent": "AgriMitra-AI-Doctor/1.0"})
        with urllib.request.urlopen(req, timeout=8) as resp:
            return Image.open(io.BytesIO(resp.read())).convert("RGB")
    if os.path.exists(src):
        return Image.open(src).convert("RGB")
    raise FileNotFoundError("No readable image provided")


def predict(image_input: str, top_k: int = 5):
    if not os.path.exists(CHECKPOINT_PATH):
        return {"success": False, "reason": "best_model.pth checkpoint not found"}

    torch = importlib.import_module("torch")
    transforms = importlib.import_module("torchvision.transforms")

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    ckpt = torch.load(CHECKPOINT_PATH, map_location=device, weights_only=True)
    arch = ckpt.get("arch", "resnet18")
    num_classes = ckpt.get("num_classes", NUM_CLASSES)
    class_names = ckpt.get("class_names") or [f"class_{i}" for i in range(num_classes)]

    model = build_model(arch, num_classes)
    model.load_state_dict(ckpt["model_state_dict"])
    model.to(device).eval()

    transform = transforms.Compose([
        transforms.Resize((IMG_SIZE, IMG_SIZE)),
        transforms.ToTensor(),
        transforms.Normalize(IMAGENET_MEAN, IMAGENET_STD),
    ])

    img = load_pil_image(image_input)
    tensor = transform(img).unsqueeze(0).to(device)

    with torch.no_grad():
        probs = torch.softmax(model(tensor), dim=1).squeeze()

    top_probs, top_indices = probs.topk(min(top_k, len(class_names)))
    top_predictions = [
        {
            "label": class_names[idx.item()].replace("___", " — ").replace("_", " "),
            "confidence": round(float(prob.item()) * 100.0, 1),
        }
        for idx, prob in zip(top_indices, top_probs)
    ]

    best_raw = class_names[top_indices[0].item()]
    parts = best_raw.split("___")
    crop = parts[0].replace("_", " ").strip()
    condition = parts[1].replace("_", " ").strip() if len(parts) > 1 else "Analyzed"

    return {
        "success": True,
        "arch": arch,
        "crop": crop,
        "condition": condition,
        "diseaseName": f"{crop} — {condition}",
        "isHealthy": "healthy" in best_raw.lower(),
        "confidence": top_predictions[0]["confidence"],
        "topPredictions": top_predictions,
    }


if __name__ == "__main__":
    img_arg = sys.argv[1] if len(sys.argv) > 1 else ""
    try:
        print(json.dumps(predict(img_arg), ensure_ascii=False))
    except Exception as exc:
        print(json.dumps({"success": False, "error": str(exc)}))
