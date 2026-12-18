const express = require('express');
const router = express.Router();
const {
    adminLogin,
    verifyAdminToken,
    getAdminOverview,
    decideBuyerApproval,
    updateOrderStatus,
    createProduct,
    updateProduct,
    deleteProduct,
    toggleFarmerStatus,
    toggleBuyerStatus,
    decideFarmerApproval,
    deleteFarmer,
    deleteBuyer
} = require('../controllers/adminController');

router.post('/login', adminLogin);
router.get('/overview', verifyAdminToken, getAdminOverview);
router.patch('/farmers/:id/decision', verifyAdminToken, decideFarmerApproval);
router.patch('/farmers/:id/status', verifyAdminToken, toggleFarmerStatus);
router.delete('/farmers/:id', verifyAdminToken, deleteFarmer);
router.patch('/buyers/:id/status', verifyAdminToken, toggleBuyerStatus);
router.delete('/buyers/:id', verifyAdminToken, deleteBuyer);
router.patch('/buyers/:id/decision', verifyAdminToken, decideBuyerApproval);
router.patch('/orders/:orderNumber/status', verifyAdminToken, updateOrderStatus);
router.post('/products', verifyAdminToken, createProduct);
router.patch('/products/:id', verifyAdminToken, updateProduct);
router.delete('/products/:id', verifyAdminToken, deleteProduct);

module.exports = router;
