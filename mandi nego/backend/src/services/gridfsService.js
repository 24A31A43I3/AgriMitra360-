const mongoose = require('mongoose');
const sharp = require('sharp');
const { AppError } = require('../middleware/errorHandler');

const BUCKET_NAME = 'cropImages';
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB per image

function getBucket() {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    throw new AppError('Database not connected for GridFS storage.', 503, 'DATABASE_UNAVAILABLE');
  }
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
    bucketName: BUCKET_NAME,
  });
}

/**
 * Validate actual binary magic bytes (not just filename extension).
 */
function detectImageFormat(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'image/png';
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

async function compressAndResize(buffer, detectedMime) {
  let pipeline = sharp(buffer).rotate().resize({
    width: 1200,
    height: 1200,
    fit: 'inside',
    withoutEnlargement: true,
  });

  if (detectedMime === 'image/png') {
    const out = await pipeline.png({ quality: 80, compressionLevel: 8 }).toBuffer();
    return { buffer: out, contentType: 'image/png' };
  }
  if (detectedMime === 'image/webp') {
    const out = await pipeline.webp({ quality: 80 }).toBuffer();
    return { buffer: out, contentType: 'image/webp' };
  }
  const out = await pipeline.jpeg({ quality: 80, mozjpeg: true }).toBuffer();
  return { buffer: out, contentType: 'image/jpeg' };
}

function uploadBufferToGridFS(bucket, { buffer, filename, contentType, metadata }) {
  return new Promise((resolve, reject) => {
    const uploadStream = bucket.openUploadStream(filename, {
      contentType,
      metadata,
    });
    uploadStream.on('error', reject);
    uploadStream.on('finish', () => {
      resolve({
        fileId: uploadStream.id,
        filename,
        contentType,
        size: buffer.length,
        uploadedAt: new Date(),
        category: metadata?.category || 'crop_quality',
      });
    });
    uploadStream.end(buffer);
  });
}

async function uploadFiveCropImages(files, categories = []) {
  if (!Array.isArray(files) || files.length !== 5) {
    throw new AppError(
      `Exactly 5 crop-quality images are required (received ${Array.isArray(files) ? files.length : 0}).`,
      400,
      'FIVE_IMAGES_REQUIRED'
    );
  }

  const bucket = getBucket();
  const uploadedRefs = [];

  try {
    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      if (!file || !file.buffer) {
        throw new AppError(`Image #${i + 1} is empty or missing.`, 400, 'INVALID_IMAGE');
      }
      if (file.size > MAX_FILE_SIZE_BYTES) {
        throw new AppError(
          `Image "${file.originalname}" exceeds maximum 5MB size limit.`,
          400,
          'IMAGE_TOO_LARGE'
        );
      }
      if (!ALLOWED_MIME_TYPES.has((file.mimetype || '').toLowerCase())) {
        throw new AppError(
          `Invalid file type for "${file.originalname}". Allowed: JPEG, JPG, PNG, WEBP.`,
          400,
          'INVALID_IMAGE_TYPE'
        );
      }

      const detectedMime = detectImageFormat(file.buffer);
      if (!detectedMime) {
        throw new AppError(
          `File "${file.originalname}" content does not match a valid JPEG, PNG, or WEBP image.`,
          400,
          'INVALID_IMAGE_CONTENT'
        );
      }

      const compressed = await compressAndResize(file.buffer, detectedMime);
      const category = categories[i] || `angle_${i + 1}`;
      const ref = await uploadBufferToGridFS(bucket, {
        buffer: compressed.buffer,
        filename: file.originalname || `crop_${i + 1}.jpg`,
        contentType: compressed.contentType,
        metadata: { category, originalMimetype: file.mimetype },
      });
      uploadedRefs.push(ref);
    }

    return uploadedRefs;
  } catch (err) {
    // Cleanup any partially uploaded GridFS files on failure
    await deleteCropImages(uploadedRefs);
    throw err;
  }
}

async function deleteCropImages(imageRefs = []) {
  if (!Array.isArray(imageRefs) || imageRefs.length === 0) return;
  try {
    const bucket = getBucket();
    for (const img of imageRefs) {
      if (img?.fileId) {
        try {
          await bucket.delete(new mongoose.Types.ObjectId(img.fileId));
        } catch {
          // Ignore already-deleted or missing file
        }
      }
    }
  } catch {
    // Ignore if DB disconnected during cleanup
  }
}

async function getGridFSImageStream(fileId) {
  const bucket = getBucket();
  const objectId = new mongoose.Types.ObjectId(fileId);
  const files = await bucket.find({ _id: objectId }).toArray();
  if (!files || files.length === 0) {
    throw new AppError('Crop image file not found in GridFS.', 404, 'IMAGE_NOT_FOUND');
  }
  return {
    fileDoc: files[0],
    stream: bucket.openDownloadStream(objectId),
  };
}

module.exports = {
  BUCKET_NAME,
  MAX_FILE_SIZE_BYTES,
  detectImageFormat,
  uploadFiveCropImages,
  deleteCropImages,
  getGridFSImageStream,
};
