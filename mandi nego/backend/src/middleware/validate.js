const { AppError } = require('./errorHandler');

function validateCropPayload(body) {
  const errors = [];
  const required = [
    ['cropName', 'Crop name'],
    ['variety', 'Crop variety'],
    ['grade', 'Crop grade'],
    ['state', 'State'],
    ['district', 'District'],
    ['harvestDate', 'Harvest date'],
  ];

  for (const [key, label] of required) {
    if (!body[key] || String(body[key]).trim() === '') {
      errors.push({ field: key, message: `${label} is required` });
    }
  }

  const quantityQtl = Number(body.quantityQtl);
  if (!Number.isFinite(quantityQtl) || quantityQtl <= 0) {
    errors.push({ field: 'quantityQtl', message: 'Quantity in quintals must be greater than zero' });
  }

  const expectedPricePerQtl = Number(body.expectedPricePerQtl);
  if (!Number.isFinite(expectedPricePerQtl) || expectedPricePerQtl <= 0) {
    errors.push({ field: 'expectedPricePerQtl', message: 'Expected selling price must be greater than zero' });
  }

  const minAcceptablePricePerQtl = Number(body.minAcceptablePricePerQtl);
  if (!Number.isFinite(minAcceptablePricePerQtl) || minAcceptablePricePerQtl <= 0) {
    errors.push({
      field: 'minAcceptablePricePerQtl',
      message: 'Minimum acceptable price must be greater than zero',
    });
  }

  if (
    Number.isFinite(expectedPricePerQtl) &&
    Number.isFinite(minAcceptablePricePerQtl) &&
    minAcceptablePricePerQtl > expectedPricePerQtl
  ) {
    errors.push({
      field: 'minAcceptablePricePerQtl',
      message: 'Minimum acceptable price cannot exceed expected selling price',
    });
  }

  if (body.harvestDate && Number.isNaN(Date.parse(body.harvestDate))) {
    errors.push({ field: 'harvestDate', message: 'Harvest date must be a valid date' });
  }

  if (errors.length > 0) {
    throw new AppError(errors[0].message, 400, 'VALIDATION_ERROR', errors);
  }
}

module.exports = {
  validateCropPayload,
};
