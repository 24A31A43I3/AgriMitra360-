const mongoose = require('mongoose');

let memoryServerInstance = null;

async function connectDatabase({ mongodbUri, useInMemoryDb = false }) {
  if (mongoose.connection.readyState === 1) {
    return { connected: true, mode: 'existing', uri: mongoose.connection.host };
  }

  let targetUri = mongodbUri;
  let mode = 'mongodb';

  if (useInMemoryDb) {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    memoryServerInstance = await MongoMemoryServer.create();
    targetUri = memoryServerInstance.getUri();
    mode = 'in-memory-dev';
  }

  await mongoose.connect(targetUri, {
    serverSelectionTimeoutMS: 4000,
  });

  return { connected: true, mode, uri: targetUri };
}

async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (memoryServerInstance) {
    await memoryServerInstance.stop();
    memoryServerInstance = null;
  }
}

function isDatabaseConnected() {
  return mongoose.connection.readyState === 1;
}

module.exports = {
  connectDatabase,
  disconnectDatabase,
  isDatabaseConnected,
};
