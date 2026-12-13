const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    username: { type: String, trim: true, lowercase: true, unique: true, sparse: true },
    passwordHash: { type: String, select: false },
    email: { type: String, trim: true, lowercase: true, sparse: true },
    phone: { type: String, trim: true, sparse: true },
    role: {
      type: String,
      enum: ['farmer', 'buyer', 'admin'],
      required: true,
      default: 'farmer',
    },
    farmerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Farmer' },
    buyerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Buyer' },
    externalUserId: { type: String, trim: true, index: true },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'mandi_users' }
);

userSchema.index({ role: 1, externalUserId: 1 });

module.exports = mongoose.models.MandiUser || mongoose.model('MandiUser', userSchema);
