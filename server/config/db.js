const mongoose = require('mongoose');

let isConnected = false;

const connectDB = async () => {
    const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/agrimitra360';

    try {
        mongoose.set('strictQuery', false);
        mongoose.set('bufferCommands', false);
        const conn = await mongoose.connect(uri, {
            serverSelectionTimeoutMS: 2000,
        });

        isConnected = true;
        console.log(`\x1b[32m✔ MongoDB Connected Successfully: ${conn.connection.host}:${conn.connection.port}/${conn.connection.name}\x1b[0m`);
    } catch (error) {
        isConnected = false;
        console.error(`\x1b[33m⚠ MongoDB Connection Notice: ${error.message}\x1b[0m`);
        console.log(`\x1b[36mℹ Tip: Ensure MongoDB service is running (mongod) or update MONGODB_URI in .env\x1b[0m`);
    }
};

// Monitor connection events
mongoose.connection.on('connected', () => {
    isConnected = true;
    console.log('\x1b[32m✔ Mongoose connected to MongoDB cluster.\x1b[0m');
});

mongoose.connection.on('error', (err) => {
    isConnected = false;
    console.error(`\x1b[31m✖ Mongoose connection error: ${err.message}\x1b[0m`);
});

mongoose.connection.on('disconnected', () => {
    isConnected = false;
    console.log('\x1b[33m⚠ Mongoose disconnected from MongoDB.\x1b[0m');
});

const getDbStatus = () => ({
    isConnected,
    readyState: mongoose.connection.readyState, // 0: disconnected, 1: connected, 2: connecting, 3: disconnecting
    stateName: ['disconnected', 'connected', 'connecting', 'disconnecting'][mongoose.connection.readyState] || 'unknown',
    databaseName: mongoose.connection.name || 'agrimitra360'
});

module.exports = { connectDB, getDbStatus };
