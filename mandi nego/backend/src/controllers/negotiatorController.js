const {
  AuditLog,
  Buyer,
  Crop,
  Deal,
  Farmer,
  Negotiation,
  NegotiationOffer,
  PricePrediction,
  User,
} = require('../models');
const { AppError } = require('../middleware/errorHandler');
const { validateCropPayload } = require('../middleware/validate');
const { findBestMandis } = require('../services/mandiService');
const { matchBuyers } = require('../services/buyerService');
const {
  startNegotiation,
  advanceNegotiationRound,
  stopNegotiation,
  buyerDeclineNegotiation,
  archiveNegotiation,
  computeAdaptiveDecision,
} = require('../services/negotiationService');
const {
  listNotifications,
  markNotificationRead,
  archiveNotification,
} = require('../services/notificationService');
const {
  buildRankedRecommendations,
  acceptDeal,
  rejectDeal,
  scheduleDealTransport,
  updateDealPayment,
  cancelOrDisputeDeal,
} = require('../services/dealService');
const { evaluateSellTiming } = require('../services/sellTimingService');
const { hashPassword, verifyPassword, signToken } = require('../services/authService');
const { addClient } = require('../services/realtimeHub');
const { recordAuditLog } = require('../services/auditService');
const { seedDemoData } = require('../config/seedDemo');
const {
  uploadFiveCropImages,
  deleteCropImages,
  getGridFSImageStream,
} = require('../services/gridfsService');
const { processPendingBuyerActivations } = require('../services/buyerActivationWorker');

function assertOwnership(resourceOwnerId, user, label = 'resource') {
  if (user.role === 'admin') return;
  const userOwner = String(user.farmerId || user.id || '');
  if (resourceOwnerId && String(resourceOwnerId) !== userOwner) {
    throw new AppError(`You do not have permission to modify this ${label}.`, 403, 'FORBIDDEN_OWNERSHIP');
  }
}

function createControllers({ mlClient, envConfig }) {
  return {
    async health(req, res) {
      const mlHealth = await mlClient.checkHealth();
      res.json({
        success: true,
        data: {
          service: 'agri-mandi-negotiator-backend',
          status: 'ok',
          mlService: mlHealth,
          demoModeAllowed: envConfig.allowDemoMode,
          timestamp: new Date().toISOString(),
        },
      });
    },

    // --- Authentication (Farmer, Admin, Buyer) ---
    async registerAuth(req, res, next) {
      try {
        const name = String(req.body.name || '').trim();
        const username = String(req.body.username || '').trim().toLowerCase();
        const password = String(req.body.password || '');
        const role = 'farmer';
        const state = String(req.body.state || 'Telangana').trim();
        const district = String(req.body.district || 'Warangal').trim();

        if (!name || !username || username.length < 3 || password.length < 6) {
          throw new AppError(
            'name, username (min 3 chars), and password (min 6 chars) are required.',
            400,
            'VALIDATION_ERROR'
          );
        }

        const existing = await User.findOne({ username }).lean();
        if (existing) {
          throw new AppError('Username is already registered.', 409, 'DUPLICATE_USERNAME');
        }

        let farmerId = null;
        if (role === 'farmer') {
          const farmer = await Farmer.create({
            name,
            phone: req.body.phone,
            state,
            district,
            preferredMandi: req.body.preferredMandi,
          });
          farmerId = farmer._id;
        }

        const user = await User.create({
          name,
          username,
          passwordHash: hashPassword(password),
          email: req.body.email,
          phone: req.body.phone,
          role,
          farmerId: farmerId || undefined,
        });

        const token = signToken(
          {
            id: String(user._id),
            role: user.role,
            username: user.username,
            farmerId: farmerId ? String(farmerId) : null,
          },
          envConfig.jwtSecret
        );

        await recordAuditLog({
          actorId: user._id,
          actorRole: user.role,
          action: 'USER_REGISTERED',
          resourceType: 'User',
          resourceId: user._id,
          ipAddress: req.ip,
        });

        res.status(201).json({
          success: true,
          data: {
            token,
            user: {
              id: user._id,
              name: user.name,
              username: user.username,
              role: user.role,
              farmerId,
            },
          },
        });
      } catch (err) {
        next(err);
      }
    },

    async loginAuth(req, res, next) {
      try {
        const username = String(req.body.username || '').trim().toLowerCase();
        const password = String(req.body.password || '');
        if (!username || !password) {
          throw new AppError('Username and password are required.', 400, 'VALIDATION_ERROR');
        }

        const user = await User.findOne({ username }).select('+passwordHash').lean();
        if (!user || !verifyPassword(password, user.passwordHash)) {
          throw new AppError('Invalid username or password.', 401, 'INVALID_CREDENTIALS');
        }

        const token = signToken(
          {
            id: String(user._id),
            role: user.role,
            username: user.username,
            farmerId: user.farmerId ? String(user.farmerId) : null,
            buyerId: user.buyerId ? String(user.buyerId) : null,
          },
          envConfig.jwtSecret
        );

        res.json({
          success: true,
          data: {
            token,
            user: {
              id: user._id,
              name: user.name,
              username: user.username,
              role: user.role,
              farmerId: user.farmerId || null,
            },
          },
        });
      } catch (err) {
        next(err);
      }
    },

    async getAuthMe(req, res) {
      res.json({ success: true, data: req.user });
    },

    async seedDemo(req, res, next) {
      try {
        if (!envConfig.allowDemoMode) {
          throw new AppError('Demo mode is disabled in this environment.', 403, 'DEMO_DISABLED');
        }
        const summary = await seedDemoData();
        res.json({ success: true, data: summary });
      } catch (err) {
        next(err);
      }
    },

    // --- Farmers & Crops ---
    async createFarmer(req, res, next) {
      try {
        const farmer = await Farmer.create({
          name: req.body.name,
          phone: req.body.phone,
          state: req.body.state,
          district: req.body.district,
          village: req.body.village,
          preferredMandi: req.body.preferredMandi,
          isDemo: Boolean(req.body.isDemo),
        });
        res.status(201).json({ success: true, data: farmer });
      } catch (err) {
        next(err);
      }
    },

    async getFarmer(req, res, next) {
      try {
        const farmer = await Farmer.findById(req.params.id).lean();
        if (!farmer) throw new AppError('Farmer not found', 404, 'FARMER_NOT_FOUND');
        res.json({ success: true, data: farmer });
      } catch (err) {
        next(err);
      }
    },

    async createCrop(req, res, next) {
      let uploadedImages = [];
      try {
        validateCropPayload(req.body);
        const categories = Array.isArray(req.body.imageCategories)
          ? req.body.imageCategories
          : typeof req.body.imageCategories === 'string'
            ? req.body.imageCategories.split(',').map((s) => s.trim())
            : [];

        uploadedImages = await uploadFiveCropImages(req.files || [], categories);

        const ownerId = req.user.farmerId || req.user.id;
        const crop = await Crop.create({
          farmerId: ownerId,
          cropName: req.body.cropName.trim(),
          variety: req.body.variety.trim(),
          grade: req.body.grade.trim(),
          quantityQtl: Number(req.body.quantityQtl),
          state: req.body.state.trim(),
          district: req.body.district.trim(),
          preferredMandi: req.body.preferredMandi ? req.body.preferredMandi.trim() : undefined,
          expectedPricePerQtl: Number(req.body.expectedPricePerQtl),
          minAcceptablePricePerQtl: Number(req.body.minAcceptablePricePerQtl),
          harvestDate: new Date(req.body.harvestDate),
          additionalInfo: req.body.additionalInfo ? String(req.body.additionalInfo).trim() : undefined,
          perishability: req.body.perishability || 'Medium',
          urgency: req.body.urgency || 'Normal',
          moisturePct: req.body.moisturePct !== undefined && req.body.moisturePct !== '' ? Number(req.body.moisturePct) : undefined,
          damagePct: req.body.damagePct !== undefined && req.body.damagePct !== '' ? Number(req.body.damagePct) : undefined,
          qualityVerified: Boolean(req.body.qualityVerified),
          storageCostPerQtlPerDay: Number(req.body.storageCostPerQtlPerDay ?? 4),
          images: uploadedImages,
        });

        await recordAuditLog({
          actorId: req.user.id,
          actorRole: req.user.role,
          action: 'CROP_CREATED',
          resourceType: 'Crop',
          resourceId: crop._id,
          details: { imageCount: uploadedImages.length },
          ipAddress: req.ip,
        });

        res.status(201).json({ success: true, data: crop });
      } catch (err) {
        if (uploadedImages.length > 0) {
          await deleteCropImages(uploadedImages);
        }
        next(err);
      }
    },

    async deleteCrop(req, res, next) {
      try {
        const crop = await Crop.findById(req.params.id);
        if (!crop) throw new AppError('Crop not found', 404, 'CROP_NOT_FOUND');
        assertOwnership(crop.farmerId, req.user, 'crop');

        await deleteCropImages(crop.images || []);
        await Crop.deleteOne({ _id: crop._id });

        await recordAuditLog({
          actorId: req.user.id,
          actorRole: req.user.role,
          action: 'CROP_DELETED',
          resourceType: 'Crop',
          resourceId: crop._id,
          ipAddress: req.ip,
        });

        res.json({ success: true, data: { deleted: true, cropId: crop._id } });
      } catch (err) {
        next(err);
      }
    },

    async listAvailableCropsForBuyers(req, res, next) {
      try {
        const filter = { status: { $in: ['Analyzed', 'Negotiating'] } };
        if (req.query.crop) {
          filter.cropName = { $regex: new RegExp(String(req.query.crop).trim(), 'i') };
        }
        if (req.query.variety) {
          filter.variety = { $regex: new RegExp(String(req.query.variety).trim(), 'i') };
        }
        if (req.query.state) {
          filter.state = { $regex: new RegExp(String(req.query.state).trim(), 'i') };
        }
        if (req.query.minQty || req.query.maxQty) {
          filter.quantityQtl = {};
          if (req.query.minQty) filter.quantityQtl.$gte = Number(req.query.minQty);
          if (req.query.maxQty) filter.quantityQtl.$lte = Number(req.query.maxQty);
        }

        const crops = await Crop.find(filter)
          .select('-minAcceptablePricePerQtl') // Protect farmer floor price from buyers
          .sort({ createdAt: -1 })
          .limit(50)
          .lean();

        res.json({ success: true, data: crops });
      } catch (err) {
        next(err);
      }
    },

    async listCropImages(req, res, next) {
      try {
        const crop = await Crop.findById(req.params.cropId).lean();
        if (!crop) throw new AppError('Crop not found', 404, 'CROP_NOT_FOUND');

        if (req.user.role === 'farmer') {
          assertOwnership(crop.farmerId, req.user, 'crop');
        } else if (req.user.role !== 'buyer') {
          throw new AppError('Unauthorized to view crop images.', 403, 'FORBIDDEN');
        }

        res.json({ success: true, data: crop.images || [] });
      } catch (err) {
        next(err);
      }
    },

    async streamCropImage(req, res, next) {
      try {
        const crop = await Crop.findById(req.params.cropId).lean();
        if (!crop) throw new AppError('Crop not found', 404, 'CROP_NOT_FOUND');

        if (req.user.role === 'farmer') {
          assertOwnership(crop.farmerId, req.user, 'crop');
        } else if (req.user.role !== 'buyer') {
          throw new AppError('Unauthorized to view crop image.', 403, 'FORBIDDEN');
        }

        const imageMeta = (crop.images || []).find(
          (img) => String(img.fileId) === String(req.params.imageId) || String(img._id) === String(req.params.imageId)
        );
        if (!imageMeta) {
          throw new AppError('Image not associated with this crop.', 404, 'IMAGE_NOT_FOUND');
        }

        const { fileDoc, stream } = await getGridFSImageStream(imageMeta.fileId);
        res.setHeader('Content-Type', fileDoc.contentType || imageMeta.contentType || 'image/jpeg');
        res.setHeader('Cache-Control', 'private, max-age=300');
        stream.on('error', next);
        stream.pipe(res);
      } catch (err) {
        next(err);
      }
    },

    async buyerExpressInterest(req, res, next) {
      try {
        const crop = await Crop.findById(req.params.cropId).lean();
        if (!crop) throw new AppError('Crop not found', 404, 'CROP_NOT_FOUND');
        if (!['Analyzed', 'Negotiating'].includes(crop.status)) {
          throw new AppError('This crop listing is no longer open for offers.', 400, 'LISTING_CLOSED');
        }

        const buyerId = req.user.buyerId;
        const offeredPrice = Number(req.body.offeredPricePerQtl);
        if (!Number.isFinite(offeredPrice) || offeredPrice <= 0) {
          throw new AppError('A valid offered price per quintal is required.', 400, 'VALIDATION_ERROR');
        }

        let negotiation = await Negotiation.findOne({
          cropId: crop._id,
          status: { $in: ['Initialized', 'In_Progress'] },
          'participants.buyerId': buyerId,
        });

        if (!negotiation) {
          const started = await startNegotiation({
            cropId: crop._id,
            buyerIds: [buyerId],
            selectedMandi: crop.preferredMandi || crop.district,
            predictedFairPrice: crop.expectedPricePerQtl,
            mode: 'live',
            farmerId: crop.farmerId,
          });
          negotiation = started.negotiation;
        }

        const updated = await advanceNegotiationRound({
          negotiationId: negotiation._id,
          liveBuyerOffers: [
            {
              buyerId,
              offeredPricePerQtl: offeredPrice,
              message: req.body.message || 'Interested in purchasing this lot',
            },
          ],
        });

        res.status(201).json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    },

    async updateCrop(req, res, next) {
      try {
        const crop = await Crop.findById(req.params.id);
        if (!crop) throw new AppError('Crop not found', 404, 'CROP_NOT_FOUND');
        assertOwnership(crop.farmerId, req.user, 'crop');

        const merged = {
          cropName: req.body.cropName ?? crop.cropName,
          variety: req.body.variety ?? crop.variety,
          grade: req.body.grade ?? crop.grade,
          quantityQtl: req.body.quantityQtl ?? crop.quantityQtl,
          state: req.body.state ?? crop.state,
          district: req.body.district ?? crop.district,
          expectedPricePerQtl: req.body.expectedPricePerQtl ?? crop.expectedPricePerQtl,
          minAcceptablePricePerQtl: req.body.minAcceptablePricePerQtl ?? crop.minAcceptablePricePerQtl,
          harvestDate: req.body.harvestDate ?? crop.harvestDate,
        };
        validateCropPayload(merged);

        Object.assign(crop, {
          ...merged,
          preferredMandi: req.body.preferredMandi ?? crop.preferredMandi,
          additionalInfo: req.body.additionalInfo ?? crop.additionalInfo,
          perishability: req.body.perishability ?? crop.perishability,
          urgency: req.body.urgency ?? crop.urgency,
          moisturePct: req.body.moisturePct ?? crop.moisturePct,
          damagePct: req.body.damagePct ?? crop.damagePct,
          qualityVerified: req.body.qualityVerified ?? crop.qualityVerified,
        });
        await crop.save();
        res.json({ success: true, data: crop });
      } catch (err) {
        next(err);
      }
    },

    async listCrops(req, res, next) {
      try {
        const filter = {};
        if (req.user?.isAuthenticated && req.user.role === 'farmer') {
          filter.farmerId = req.user.farmerId || req.user.id;
        }
        const crops = await Crop.find(filter).sort({ createdAt: -1 }).limit(50).lean();
        const cropIds = crops.map((c) => c._id);
        let dealByCrop = {};
        let activeNegByCrop = {};
        if (cropIds.length > 0) {
          const [deals, activeNegs] = await Promise.all([
            Deal.find({ cropId: { $in: cropIds } }).sort({ createdAt: -1 }).lean(),
            Negotiation.find({
              cropId: { $in: cropIds },
              status: { $in: ['Initialized', 'In_Progress'] },
            })
              .sort({ updatedAt: -1 })
              .lean(),
          ]);
          deals.forEach((d) => {
            const k = String(d.cropId);
            if (!dealByCrop[k]) dealByCrop[k] = d;
          });
          activeNegs.forEach((n) => {
            const k = String(n.cropId);
            if (!activeNegByCrop[k]) activeNegByCrop[k] = String(n._id);
          });
        }
        const enriched = crops.map((c) => {
          const deal = dealByCrop[String(c._id)] || null;
          const isSold = c.status === 'Sold' || Boolean(deal);
          return {
            ...c,
            status: isSold ? 'Sold' : c.status,
            soldDeal: deal,
            activeNegotiationId: isSold ? null : (activeNegByCrop[String(c._id)] || null),
          };
        });
        res.json({ success: true, data: enriched });
      } catch (err) {
        next(err);
      }
    },

    async getCrop(req, res, next) {
      try {
        const crop = await Crop.findById(req.params.id).lean();
        if (!crop) throw new AppError('Crop not found', 404, 'CROP_NOT_FOUND');
        if (req.user?.isAuthenticated && req.user.role === 'farmer') {
          assertOwnership(crop.farmerId, req.user, 'crop');
        }
        res.json({ success: true, data: crop });
      } catch (err) {
        next(err);
      }
    },

    async getDashboardSummary(req, res, next) {
      try {
        const farmerFilter =
          req.user?.role === 'farmer' ? { farmerId: req.user.farmerId || req.user.id } : {};
        const [cropsCount, negotiations, deals] = await Promise.all([
          Crop.countDocuments(farmerFilter),
          Negotiation.find(farmerFilter).sort({ updatedAt: -1 }).limit(20).lean(),
          Deal.find(farmerFilter).sort({ createdAt: -1 }).limit(20).lean(),
        ]);

        const activeNegotiations = negotiations.filter((n) =>
          ['Initialized', 'In_Progress'].includes(n.status)
        );
        const pendingOffers = activeNegotiations.reduce(
          (sum, n) => sum + (n.participants || []).filter((p) => p.currentOfferPerQtl > 0).length,
          0
        );
        const bestOffer = activeNegotiations.reduce(
          (max, n) => Math.max(max, n.bestOfferPerQtl || 0),
          0
        );
        const estNetEarnings = deals
          .filter((d) => !['Cancelled', 'Rejected'].includes(d.status))
          .reduce((sum, d) => sum + (d.netRevenue || 0), 0);

        res.json({
          success: true,
          data: {
            totalCropsListed: cropsCount,
            activeNegotiationsCount: activeNegotiations.length,
            pendingBuyerOffers: pendingOffers,
            bestAvailableOfferPerQtl: bestOffer,
            estimatedNetEarnings: estNetEarnings,
            completedDealsCount: deals.filter((d) => d.status === 'Completed' || d.status === 'Accepted').length,
            recentNegotiations: negotiations.slice(0, 5),
            recentDeals: deals.slice(0, 5),
          },
        });
      } catch (err) {
        next(err);
      }
    },

    // --- ML Price Prediction & Mandi ---
    async getMandiMeta(req, res, next) {
      try {
        const meta = await mlClient.getMeta();
        res.json({ success: true, data: meta });
      } catch (err) {
        next(err);
      }
    },

    async getMlEvaluation(req, res, next) {
      try {
        const report = await mlClient.getEvaluation();
        res.json({ success: true, data: report });
      } catch (err) {
        next(err);
      }
    },

    async getLiveMarket(req, res, next) {
      try {
        const data = await mlClient.getLiveMarket(req.query);
        res.json({ success: true, data });
      } catch (err) {
        next(err);
      }
    },

    async predictPrice(req, res, next) {
      try {
        const {
          cropId,
          commodity,
          variety,
          grade,
          state,
          mandi,
          distanceKm,
          arrivalsQtl,
          buyerDemandScore,
        } = req.body;

        if (!commodity || !variety || !grade || !state || !mandi) {
          throw new AppError(
            'commodity, variety, grade, state, and mandi are required for price prediction.',
            400,
            'VALIDATION_ERROR'
          );
        }

        const mlResult = await mlClient.predictPrice({
          commodity,
          variety,
          grade,
          state,
          mandi,
          distanceKm,
          arrivalsQtl,
          buyerDemandScore,
        });

        const saved = await PricePrediction.create({
          cropId: cropId || undefined,
          commodity,
          variety,
          grade,
          state,
          mandi,
          distanceKm: Number(distanceKm ?? 35),
          arrivalsQtl: Number(arrivalsQtl ?? 1200),
          buyerDemandScore: Number(buyerDemandScore ?? 0.78),
          predictedModalPrice: mlResult.predicted_modal_price,
          estimatedMinPrice: mlResult.estimated_min_price,
          estimatedMaxPrice: mlResult.estimated_max_price,
          recommendedSellingPrice: mlResult.recommended_selling_price,
          suggestedNegotiationFloor: mlResult.suggested_negotiation_floor,
          marketTrend: mlResult.market_trend,
          uncertaintyRange: mlResult.uncertainty_range,
          confidenceScore: mlResult.confidence_score,
          modelName: mlResult.model_name,
          dataSource: mlResult.data_source,
          isDemoData: mlResult.is_demo_data,
        });

        res.json({
          success: true,
          data: {
            predictionId: saved._id,
            ...mlResult,
          },
        });
      } catch (err) {
        next(err);
      }
    },

    async getPriceHistory(req, res, next) {
      try {
        const { commodity, state, mandi, limit } = req.query;
        if (!commodity) {
          throw new AppError('commodity query parameter is required', 400, 'VALIDATION_ERROR');
        }
        const history = await mlClient.getPriceHistory({
          commodity,
          state,
          mandi,
          limit: Number(limit || 30),
        });
        res.json({ success: true, data: history });
      } catch (err) {
        next(err);
      }
    },

    async findBestMandi(req, res, next) {
      try {
        const { commodity, grade, state, quantityQtl, preferredMandi, predictedFairPrice } = req.body;
        if (!commodity || !quantityQtl) {
          throw new AppError('commodity and quantityQtl are required', 400, 'VALIDATION_ERROR');
        }
        const result = await findBestMandis({
          commodity,
          grade,
          state,
          quantityQtl,
          preferredMandi,
          predictedFairPrice,
        });
        res.json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    },

    async sellTimingHandler(req, res, next) {
      try {
        const timing = evaluateSellTiming(req.body || {});
        res.json({ success: true, data: timing });
      } catch (err) {
        next(err);
      }
    },

    // --- Buyers, Registration, Login & Admin Approvals ---
    async matchBuyersHandler(req, res, next) {
      try {
        const { commodity, grade, quantityQtl, state, predictedFairPrice, mode } = req.body;
        if (!commodity || !quantityQtl) {
          throw new AppError('commodity and quantityQtl are required', 400, 'VALIDATION_ERROR');
        }
        const effectiveMode = mode === 'demo' && envConfig.allowDemoMode ? 'demo' : 'live';
        const result = await matchBuyers({
          commodity,
          grade: grade || 'Grade A Standard',
          quantityQtl,
          state,
          predictedFairPrice,
          mode: effectiveMode,
        });
        res.json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    },

    async listBuyers(req, res, next) {
      try {
        const filter = { isActive: true, isDemo: false };
        if (req.query.includePending !== 'true') {
          filter.verificationStatus = 'Verified';
        }
        const buyers = await Buyer.find(filter).sort({ reputationScore: -1, createdAt: -1 }).lean();
        res.json({ success: true, data: buyers });
      } catch (err) {
        next(err);
      }
    },

    async adminListBuyers(req, res, next) {
      try {
        const buyers = await Buyer.find({ isDemo: false }).sort({ createdAt: -1 }).lean();
        res.json({ success: true, data: buyers });
      } catch (err) {
        next(err);
      }
    },

    async adminApproveBuyer(req, res, next) {
      try {
        const buyer = await Buyer.findByIdAndUpdate(
          req.params.id,
          { $set: { verificationStatus: 'Verified', rejectionReason: '' } },
          { new: true }
        ).lean();
        if (!buyer) throw new AppError('Buyer not found', 404, 'BUYER_NOT_FOUND');

        await recordAuditLog({
          actorId: req.user.id,
          actorRole: req.user.role,
          action: 'BUYER_APPROVED',
          resourceType: 'Buyer',
          resourceId: buyer._id,
          ipAddress: req.ip,
        });

        res.json({ success: true, data: buyer });
      } catch (err) {
        next(err);
      }
    },

    async adminRejectBuyer(req, res, next) {
      try {
        const buyer = await Buyer.findByIdAndUpdate(
          req.params.id,
          {
            $set: {
              verificationStatus: 'Rejected',
              rejectionReason: req.body?.reason || 'Rejected by admin verification',
            },
          },
          { new: true }
        ).lean();
        if (!buyer) throw new AppError('Buyer not found', 404, 'BUYER_NOT_FOUND');

        await recordAuditLog({
          actorId: req.user.id,
          actorRole: req.user.role,
          action: 'BUYER_REJECTED',
          resourceType: 'Buyer',
          resourceId: buyer._id,
          details: { reason: buyer.rejectionReason },
          ipAddress: req.ip,
        });

        res.json({ success: true, data: buyer });
      } catch (err) {
        next(err);
      }
    },

    async loginBuyer(req, res, next) {
      try {
        await processPendingBuyerActivations();

        const rawIdentifier = String(
          req.body.identifier || req.body.username || req.body.email || req.body.mobile || ''
        ).trim();
        const password = String(req.body.password || '');
        if (!rawIdentifier || !password) {
          throw new AppError(
            'Email / username / mobile number and password are required.',
            400,
            'VALIDATION_ERROR'
          );
        }

        const lowerId = rawIdentifier.toLowerCase();
        const buyer = await Buyer.findOne({
          isActive: true,
          $or: [{ username: lowerId }, { email: lowerId }, { mobile: rawIdentifier }],
        })
          .select('+passwordHash')
          .lean();

        if (!buyer || !verifyPassword(password, buyer.passwordHash)) {
          throw new AppError('Invalid login credentials.', 401, 'INVALID_CREDENTIALS');
        }

        if (buyer.accountStatus === 'PENDING_ACTIVATION') {
          throw new AppError(
            'Your buyer account is waiting for Admin approval. Please wait until an administrator approves your account.',
            403,
            'BUYER_PENDING_ACTIVATION'
          );
        }
        if (buyer.accountStatus === 'SUSPENDED') {
          throw new AppError('Your buyer account is suspended.', 403, 'BUYER_SUSPENDED');
        }

        const { passwordHash, ...safeBuyer } = buyer;
        const token = signToken(
          {
            id: String(buyer._id),
            role: 'buyer',
            username: buyer.username,
            buyerId: String(buyer._id),
          },
          envConfig.jwtSecret
        );
        res.json({ success: true, data: { token, buyer: safeBuyer } });
      } catch (err) {
        next(err);
      }
    },

    async getBuyerActivationStatus(req, res, next) {
      try {
        await processPendingBuyerActivations();
        const buyer = await Buyer.findById(req.params.id)
          .select('buyerCode username businessName accountStatus registeredAt scheduledActivationAt activatedAt')
          .lean();
        if (!buyer) throw new AppError('Buyer not found', 404, 'BUYER_NOT_FOUND');

        const remainingMs =
          buyer.accountStatus === 'ACTIVE' || !buyer.scheduledActivationAt
            ? 0
            : Math.max(0, new Date(buyer.scheduledActivationAt).getTime() - Date.now());

        res.json({
          success: true,
          data: {
            ...buyer,
            remainingSeconds: Math.ceil(remainingMs / 1000),
          },
        });
      } catch (err) {
        next(err);
      }
    },

    async getBuyer(req, res, next) {
      try {
        const buyer = await Buyer.findById(req.params.id).lean();
        if (!buyer) throw new AppError('Buyer not found', 404, 'BUYER_NOT_FOUND');
        res.json({ success: true, data: buyer });
      } catch (err) {
        next(err);
      }
    },

    async updateBuyerCapacity(req, res, next) {
      try {
        const buyerId = req.user.buyerId;
        if (!buyerId) throw new AppError('Buyer identity missing from token.', 403, 'FORBIDDEN');
        const updates = {};
        if (req.body.maxPurchasingCapacityQtl !== undefined) {
          updates.maxPurchasingCapacityQtl = Number(req.body.maxPurchasingCapacityQtl);
        }
        if (req.body.initialOfferedPricePerQtl !== undefined) {
          updates.initialOfferedPricePerQtl = Number(req.body.initialOfferedPricePerQtl);
        }
        if (Array.isArray(req.body.requiredCrops) && req.body.requiredCrops.length > 0) {
          updates.requiredCrops = req.body.requiredCrops;
        }
        const buyer = await Buyer.findByIdAndUpdate(buyerId, { $set: updates }, { new: true }).lean();
        res.json({ success: true, data: buyer });
      } catch (err) {
        next(err);
      }
    },

    async updateBuyerProfile(req, res, next) {
      try {
        const buyerId = req.user.buyerId;
        const userId = req.user.id;
        if (!buyerId) throw new AppError('Buyer identity missing from token.', 403, 'FORBIDDEN');

        const buyerUpdates = {};
        const allowedBuyerFields = [
          'businessName',
          'email',
          'mobile',
          'businessAddress',
          'district',
          'state',
          'location',
          'category',
          'paymentTerms',
        ];
        allowedBuyerFields.forEach((k) => {
          if (req.body[k] !== undefined && String(req.body[k]).trim() !== '') {
            buyerUpdates[k] = String(req.body[k]).trim();
          }
        });
        if (req.body.maxPurchasingCapacityQtl !== undefined && req.body.maxPurchasingCapacityQtl !== '') {
          buyerUpdates.maxPurchasingCapacityQtl = Number(req.body.maxPurchasingCapacityQtl);
        }

        const userUpdates = {};
        if (req.body.username !== undefined && String(req.body.username).trim() !== '') {
          const cleanUser = String(req.body.username).trim().toLowerCase();
          if (cleanUser.length < 3) {
            throw new AppError('Username must be at least 3 characters.', 400, 'VALIDATION_ERROR');
          }
          const existing = await UserAccount.findOne({ username: cleanUser, _id: { $ne: userId } }).lean();
          if (existing) {
            throw new AppError('Username is already taken. Please choose another.', 409, 'DUPLICATE_USERNAME');
          }
          userUpdates.username = cleanUser;
        }
        if (req.body.businessName) {
          userUpdates.name = String(req.body.businessName).trim();
        }
        if (req.body.password !== undefined && String(req.body.password).length > 0) {
          if (String(req.body.password).length < 6) {
            throw new AppError('New password must be at least 6 characters.', 400, 'VALIDATION_ERROR');
          }
          userUpdates.passwordHash = hashPassword(String(req.body.password));
        }

        const [buyer, user] = await Promise.all([
          Object.keys(buyerUpdates).length
            ? Buyer.findByIdAndUpdate(buyerId, { $set: buyerUpdates }, { new: true }).lean()
            : Buyer.findById(buyerId).lean(),
          userId && Object.keys(userUpdates).length
            ? UserAccount.findByIdAndUpdate(userId, { $set: userUpdates }, { new: true }).lean()
            : UserAccount.findById(userId).lean(),
        ]);

        res.json({
          success: true,
          data: {
            buyer,
            user: user
              ? {
                  id: user._id,
                  username: user.username,
                  name: user.name,
                  role: user.role,
                  buyerId: user.buyerId,
                }
              : null,
          },
        });
      } catch (err) {
        next(err);
      }
    },

    async createBuyer(req, res, next) {
      try {
        const username = String(req.body.username || '').trim().toLowerCase();
        const password = String(req.body.password || '');
        const email = String(req.body.email || '').trim().toLowerCase();
        const mobile = String(req.body.mobile || '').trim();
        const businessName = String(req.body.businessName || '').trim();
        const businessAddress = String(req.body.businessAddress || '').trim();
        const district = String(req.body.district || '').trim();
        const state = String(req.body.state || '').trim();
        const location = String(req.body.location || '').trim();

        if (!username || username.length < 3) {
          throw new AppError('Username must be at least 3 characters.', 400, 'VALIDATION_ERROR');
        }
        if (!password || password.length < 6) {
          throw new AppError('Password must be at least 6 characters.', 400, 'VALIDATION_ERROR');
        }
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          throw new AppError('A valid email address is required.', 400, 'VALIDATION_ERROR');
        }
        if (!mobile || !/^[0-9+\-\s]{10,15}$/.test(mobile)) {
          throw new AppError('A valid mobile number (10–15 digits) is required.', 400, 'VALIDATION_ERROR');
        }
        if (!businessName || !businessAddress || !state || !district || !location) {
          throw new AppError(
            'Business name, state, district, mandi/hub location, and business address are required.',
            400,
            'VALIDATION_ERROR'
          );
        }

        const [dupUsername, dupEmail, dupMobile] = await Promise.all([
          Buyer.findOne({ username }).lean(),
          Buyer.findOne({ email }).lean(),
          Buyer.findOne({ mobile }).lean(),
        ]);
        if (dupUsername) throw new AppError('Username is already registered.', 409, 'DUPLICATE_USERNAME');
        if (dupEmail) throw new AppError('Email address is already registered.', 409, 'DUPLICATE_EMAIL');
        if (dupMobile) throw new AppError('Mobile number is already registered.', 409, 'DUPLICATE_MOBILE');

        const requiredCrops = Array.isArray(req.body.requiredCrops)
          ? req.body.requiredCrops.map((c) => String(c).trim()).filter(Boolean)
          : [];
        if (requiredCrops.length === 0) {
          throw new AppError('Select at least one required crop.', 400, 'VALIDATION_ERROR');
        }

        const minQty = Number(req.body.minQuantityQtl);
        const maxCap = Number(req.body.maxPurchasingCapacityQtl);
        const hasInitialOffer =
          req.body.initialOfferedPricePerQtl !== undefined &&
          req.body.initialOfferedPricePerQtl !== null &&
          req.body.initialOfferedPricePerQtl !== '';
        const initialOffer = hasInitialOffer ? Number(req.body.initialOfferedPricePerQtl) : null;
        const hasMaxBudget =
          req.body.maxBudgetPerQtl !== undefined &&
          req.body.maxBudgetPerQtl !== null &&
          req.body.maxBudgetPerQtl !== '';
        const maxBudget = hasMaxBudget ? Number(req.body.maxBudgetPerQtl) : initialOffer;

        if (!Number.isFinite(minQty) || minQty <= 0 || !Number.isFinite(maxCap) || maxCap < minQty) {
          throw new AppError(
            'Max purchasing capacity must be greater than or equal to minimum purchasing quantity.',
            400,
            'VALIDATION_ERROR'
          );
        }
        if (initialOffer !== null && (!Number.isFinite(initialOffer) || initialOffer <= 0)) {
          throw new AppError('Initial offered price must be greater than zero.', 400, 'VALIDATION_ERROR');
        }
        if (initialOffer !== null && maxBudget !== null && maxBudget < initialOffer) {
          throw new AppError('Maximum purchasing budget cannot be less than initial offered price.', 400, 'VALIDATION_ERROR');
        }

        // Persistent automatic activation delay: random 5–20 seconds (or configured override)
        const delayMs =
          envConfig.autoApproveBuyerDelayMs !== null && Number.isFinite(envConfig.autoApproveBuyerDelayMs)
            ? Math.max(0, envConfig.autoApproveBuyerDelayMs)
            : 5000 + Math.floor(Math.random() * 15001);

        const now = new Date();
        const scheduledActivationAt = new Date(now.getTime() + delayMs);

        const buyer = await Buyer.create({
          buyerCode: req.body.buyerCode || `BUY-${Date.now().toString().slice(-6)}`,
          username,
          passwordHash: hashPassword(password),
          email,
          mobile,
          businessName,
          businessAddress,
          category: req.body.category,
          state,
          district,
          location,
          distanceKm: Number(req.body.distanceKm ?? 30),
          requiredCrops,
          acceptedGrades: req.body.acceptedGrades,
          minQuantityQtl: minQty,
          maxPurchasingCapacityQtl: maxCap,
          initialOfferedPricePerQtl: initialOffer,
          maxBudgetPerQtl: maxBudget,
          paymentTerms: req.body.paymentTerms || 'Same Day Bank Transfer',
          transportationAvailable: Boolean(req.body.transportationAvailable),
          accountStatus: 'PENDING_ACTIVATION',
          registeredAt: now,
          scheduledActivationAt,
          verificationStatus: 'Pending',
          isDemo: false,
        });

        const safeBuyer = buyer.toObject();
        delete safeBuyer.passwordHash;

        res.status(201).json({
          success: true,
          data: {
            ...safeBuyer,
            activationDelaySeconds: Math.ceil(delayMs / 1000),
          },
        });
      } catch (err) {
        next(err);
      }
    },

    // --- Negotiations ---
    async startNegotiationHandler(req, res, next) {
      try {
        const {
          cropId,
          buyerIds,
          selectedMandi,
          predictedFairPrice,
          marketTrend,
          predictionId,
          mode,
          strategy,
          maxRounds,
          timeoutHours,
        } = req.body;

        if (!cropId) {
          throw new AppError('cropId is required to start negotiation', 400, 'VALIDATION_ERROR');
        }

        const crop = await Crop.findById(cropId).lean();
        if (!crop) throw new AppError('Crop record not found', 404, 'CROP_NOT_FOUND');
        assertOwnership(crop.farmerId, req.user, 'crop');

        const effectiveMode = mode === 'demo' && envConfig.allowDemoMode ? 'demo' : 'live';
        const result = await startNegotiation({
          cropId,
          buyerIds,
          selectedMandi,
          predictedFairPrice,
          marketTrend,
          predictionId,
          mode: effectiveMode,
          strategy: strategy || 'balanced',
          maxRounds: Number(maxRounds || envConfig.defaultMaxRounds),
          timeoutHours: Number(timeoutHours || 24),
          farmerId: req.user.farmerId || req.user.id,
        });
        res.status(201).json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    },

    async counterNegotiationHandler(req, res, next) {
      try {
        const neg = await Negotiation.findById(req.params.id).lean();
        if (!neg) throw new AppError('Negotiation session not found', 404, 'NEGOTIATION_NOT_FOUND');

        if (req.user.role === 'buyer') {
          const buyerId = String(req.user.buyerId || '');
          const isParticipant = (neg.participants || []).some((p) => String(p.buyerId) === buyerId);
          if (!isParticipant) {
            throw new AppError('You are not a participant in this negotiation.', 403, 'FORBIDDEN_PARTICIPANT');
          }
          const incomingOffers = (req.body.liveBuyerOffers || []).filter(
            (o) => String(o.buyerId) === buyerId
          );
          if (incomingOffers.length === 0) {
            throw new AppError('Buyers can only submit offers for their own buyer account.', 403, 'FORBIDDEN_OFFER');
          }
          const result = await advanceNegotiationRound({
            negotiationId: req.params.id,
            liveBuyerOffers: incomingOffers,
          });
          return res.json({ success: true, data: result });
        }

        assertOwnership(neg.farmerId, req.user, 'negotiation');
        const result = await advanceNegotiationRound({
          negotiationId: req.params.id,
          liveBuyerOffers: req.body.liveBuyerOffers || [],
          targetBuyerId: req.body.targetBuyerId || null,
          customCounterPrice: req.body.customCounterPrice ?? null,
          customMessage: req.body.customMessage || '',
        });
        return res.json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    },

    async listNegotiations(req, res, next) {
      try {
        const filter = {};
        if (req.user?.role === 'farmer') {
          filter.farmerId = req.user.farmerId || req.user.id;
        }
        if (req.query.archived === 'true') filter.isArchived = true;
        else if (req.query.archived === 'false') filter.isArchived = { $ne: true };
        const page = Math.max(1, Number(req.query.page || 1));
        const limit = Math.min(50, Math.max(1, Number(req.query.limit || 25)));
        const list = await Negotiation.find(filter)
          .sort({ createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean();
        res.json({ success: true, data: list });
      } catch (err) {
        next(err);
      }
    },

    async listBuyerNegotiations(req, res, next) {
      try {
        const buyerId = req.params.id;
        if (req.user.role === 'buyer' && String(req.user.buyerId) !== String(buyerId)) {
          throw new AppError('Cannot access another buyer’s negotiations.', 403, 'FORBIDDEN_OWNERSHIP');
        }
        const filter = { 'participants.buyerId': buyerId };
        if (req.query.archived === 'true') filter.isArchived = true;
        else if (req.query.archived === 'false') filter.isArchived = { $ne: true };
        const list = await Negotiation.find(filter).sort({ createdAt: -1 }).limit(50).lean();
        const isolated = list.map((n) => ({
          ...n,
          participants: (n.participants || []).filter((p) => String(p.buyerId) === String(buyerId)),
        }));
        res.json({ success: true, data: isolated });
      } catch (err) {
        next(err);
      }
    },

    async getNegotiation(req, res, next) {
      try {
        const negotiation = await Negotiation.findById(req.params.id).lean();
        if (!negotiation) throw new AppError('Negotiation not found', 404, 'NEGOTIATION_NOT_FOUND');

        const buyerId =
          req.user.role === 'buyer'
            ? String(req.user.buyerId)
            : req.query.buyerId
              ? String(req.query.buyerId)
              : null;

        if (req.user.role === 'farmer') {
          assertOwnership(negotiation.farmerId, req.user, 'negotiation');
        }

        const offerFilter = { negotiationId: negotiation._id };
        if (buyerId) {
          const isParticipant = (negotiation.participants || []).some(
            (p) => String(p.buyerId) === buyerId
          );
          if (req.user.role === 'buyer' && !isParticipant) {
            throw new AppError('You are not a participant in this negotiation.', 403, 'FORBIDDEN_PARTICIPANT');
          }
          offerFilter.buyerId = buyerId;
        }

        const offers = await NegotiationOffer.find(offerFilter)
          .sort({ round: 1, createdAt: 1 })
          .lean();

        if (buyerId) {
          const isolatedNeg = {
            ...negotiation,
            participants: (negotiation.participants || []).filter(
              (p) => String(p.buyerId) === buyerId
            ),
          };
          return res.json({
            success: true,
            data: { negotiation: isolatedNeg, offers, recommendations: null },
          });
        }

        const crop = await Crop.findById(negotiation.cropId).lean();
        const adaptiveDecision = await computeAdaptiveDecision({ negotiation, crop });
        const recommendations = buildRankedRecommendations(negotiation);
        return res.json({
          success: true,
          data: { negotiation, offers, recommendations, adaptiveDecision },
        });
      } catch (err) {
        next(err);
      }
    },

    async getNegotiationOffers(req, res, next) {
      try {
        const negotiation = await Negotiation.findById(req.params.id).lean();
        if (!negotiation) throw new AppError('Negotiation not found', 404, 'NEGOTIATION_NOT_FOUND');
        const filter = { negotiationId: req.params.id };
        if (req.user.role === 'buyer') {
          filter.buyerId = req.user.buyerId;
        } else if (req.user.role === 'farmer') {
          assertOwnership(negotiation.farmerId, req.user, 'negotiation');
        }
        const offers = await NegotiationOffer.find(filter).sort({ round: 1, createdAt: 1 }).lean();
        res.json({ success: true, data: offers });
      } catch (err) {
        next(err);
      }
    },

    async stopNegotiationHandler(req, res, next) {
      try {
        const existing = await Negotiation.findById(req.params.id).lean();
        if (!existing) throw new AppError('Negotiation session not found', 404, 'NEGOTIATION_NOT_FOUND');
        assertOwnership(existing.farmerId, req.user, 'negotiation');

        const updated = await stopNegotiation({
          negotiationId: req.params.id,
          reason: req.body?.reason || 'Stopped by farmer',
        });
        await recordAuditLog({
          actorId: req.user.id,
          actorRole: req.user.role,
          action: 'NEGOTIATION_STOPPED',
          resourceType: 'Negotiation',
          resourceId: req.params.id,
          ipAddress: req.ip,
        });
        res.json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    },

    async buyerDeclineHandler(req, res, next) {
      try {
        const buyerId = req.user.role === 'buyer' ? req.user.buyerId : req.body.buyerId;
        if (!buyerId) throw new AppError('buyerId is required', 400, 'VALIDATION_ERROR');
        const updated = await buyerDeclineNegotiation({
          negotiationId: req.params.id,
          buyerId,
          reason: req.body?.reason || 'Buyer declined offer',
        });
        res.json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    },

    async archiveNegotiationHandler(req, res, next) {
      try {
        const existing = await Negotiation.findById(req.params.id).lean();
        if (!existing) throw new AppError('Negotiation session not found', 404, 'NEGOTIATION_NOT_FOUND');
        if (req.user.role === 'farmer') {
          assertOwnership(existing.farmerId, req.user, 'negotiation');
        }
        const archive = req.body?.archive !== undefined ? Boolean(req.body.archive) : true;
        const updated = await archiveNegotiation({ negotiationId: req.params.id, archive });
        res.json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    },

    async getRecommendation(req, res, next) {
      try {
        const negotiation = await Negotiation.findById(req.params.id).lean();
        if (!negotiation) throw new AppError('Negotiation not found', 404, 'NEGOTIATION_NOT_FOUND');
        assertOwnership(negotiation.farmerId, req.user, 'negotiation');
        const recommendations = buildRankedRecommendations(negotiation);
        res.json({ success: true, data: recommendations });
      } catch (err) {
        next(err);
      }
    },

    // --- Deals, Logistics & Payments ---
    async acceptDealHandler(req, res, next) {
      try {
        const negotiation = await Negotiation.findById(req.params.id).lean();
        if (!negotiation) throw new AppError('Negotiation session not found', 404, 'NEGOTIATION_NOT_FOUND');
        assertOwnership(negotiation.farmerId, req.user, 'negotiation');

        const deal = await acceptDeal({
          negotiationId: req.params.id,
          buyerId: req.body?.buyerId,
          allowBelowMinOverride: Boolean(req.body?.allowBelowMinOverride),
          idempotencyKey: req.headers['x-idempotency-key'] || req.body?.idempotencyKey || null,
          actorId: req.user.id,
        });

        await recordAuditLog({
          actorId: req.user.id,
          actorRole: req.user.role,
          action: 'DEAL_ACCEPTED',
          resourceType: 'Deal',
          resourceId: deal._id,
          details: { dealCode: deal.dealCode, agreedPricePerQtl: deal.agreedPricePerQtl },
          ipAddress: req.ip,
        });

        res.status(201).json({ success: true, data: deal });
      } catch (err) {
        next(err);
      }
    },

    async rejectDealHandler(req, res, next) {
      try {
        const negotiation = await Negotiation.findById(req.params.id).lean();
        if (!negotiation) throw new AppError('Negotiation session not found', 404, 'NEGOTIATION_NOT_FOUND');
        assertOwnership(negotiation.farmerId, req.user, 'negotiation');

        const result = await rejectDeal({
          negotiationId: req.params.id,
          reason: req.body?.reason,
        });
        res.json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    },

    async listDeals(req, res, next) {
      try {
        const filter = {};
        if (req.user?.role === 'farmer') filter.farmerId = req.user.farmerId || req.user.id;
        else if (req.user?.role === 'buyer') filter.buyerId = req.user.buyerId;
        const deals = await Deal.find(filter).sort({ createdAt: -1 }).limit(30).lean();
        res.json({ success: true, data: deals });
      } catch (err) {
        next(err);
      }
    },

    async getDeal(req, res, next) {
      try {
        const deal = await Deal.findById(req.params.id).lean();
        if (!deal) throw new AppError('Deal not found', 404, 'DEAL_NOT_FOUND');
        res.json({ success: true, data: deal });
      } catch (err) {
        next(err);
      }
    },

    async scheduleTransportHandler(req, res, next) {
      try {
        const deal = await scheduleDealTransport({
          dealId: req.params.id,
          ...req.body,
          actorId: req.user.id,
          actorRole: req.user.role,
        });
        res.json({ success: true, data: deal });
      } catch (err) {
        next(err);
      }
    },

    async updatePaymentHandler(req, res, next) {
      try {
        const deal = await updateDealPayment({
          dealId: req.params.id,
          ...req.body,
          actorId: req.user.id,
        });
        res.json({ success: true, data: deal });
      } catch (err) {
        next(err);
      }
    },

    async cancelOrDisputeHandler(req, res, next) {
      try {
        const deal = await cancelOrDisputeDeal({
          dealId: req.params.id,
          action: req.body.action,
          reason: req.body.reason,
          actorId: req.user.id,
        });
        res.json({ success: true, data: deal });
      } catch (err) {
        next(err);
      }
    },

    // --- Notifications, SSE & Audit Logs ---
    async listNotificationsHandler(req, res, next) {
      try {
        const role = req.user.role === 'buyer' ? 'buyer' : req.query.role || 'farmer';
        const buyerId = req.user.role === 'buyer' ? req.user.buyerId : req.query.buyerId;
        const result = await listNotifications({
          role,
          buyerId,
          includeArchived: req.query.includeArchived === 'true',
        });
        res.json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    },

    async markNotificationReadHandler(req, res, next) {
      try {
        const updated = await markNotificationRead(req.params.id);
        res.json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    },

    async archiveNotificationHandler(req, res, next) {
      try {
        const updated = await archiveNotification(req.params.id);
        res.json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    },

    async listAuditLogs(req, res, next) {
      try {
        const logs = await AuditLog.find({}).sort({ createdAt: -1 }).limit(100).lean();
        res.json({ success: true, data: logs });
      } catch (err) {
        next(err);
      }
    },

    streamEvents(req, res) {
      const role = req.user.role === 'buyer' ? 'buyer' : 'farmer';
      const buyerId = role === 'buyer' ? String(req.user.buyerId) : null;
      const lastEventId = req.headers['last-event-id'] || req.query.lastEventId || null;

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      res.write(`event: connected\ndata: ${JSON.stringify({ role, buyerId })}\n\n`);

      const cleanup = addClient({ role, buyerId, res, lastEventId });
      const keepAlive = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          // ignore
        }
      }, 20000);

      req.on('close', () => {
        clearInterval(keepAlive);
        cleanup();
      });
    },
  };
}

module.exports = { createControllers };
