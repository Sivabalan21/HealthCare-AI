'use strict';

const Redis = require('ioredis');
const logger = require('./logger');

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
let redisAvailable = false;
let redisClient = null;

function getRedisClient() {
  if (!redisClient) {
    redisClient = new Redis(REDIS_URL, {
      retryStrategy: (times) => {
        if (times > 3) {
          logger.warn('Redis unavailable after 3 retries - queue disabled, using DB-only mode');
          return null;
        }
        return Math.min(times * 500, 3000);
      },
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      lazyConnect: true,
    });
    redisClient.on('error', (err) => {
      if (redisAvailable) logger.warn('Redis connection lost:', { error: err.message });
      redisAvailable = false;
    });
    redisClient.on('connect', () => { redisAvailable = true; logger.info('Redis connected'); });
  }
  return redisClient;
}

function isRedisAvailable() { return redisAvailable; }

const NOTIFICATION_QUEUE = 'hc:notifications:queue';
const NOTIFICATION_PROCESSING = 'hc:notifications:processing';

async function enqueueNotification(notification) {
  console.log("Please", redisAvailable)
  if (!redisAvailable) {
    console.log("NO")
    logger.warn('Redis unavailable - notification will not be queued (DB record still saved)');
    return false;
  }
  try {
    const client = getRedisClient();
    await client.lpush(NOTIFICATION_QUEUE, JSON.stringify(notification));
    return true;
  } catch (err) {
    logger.warn('Enqueue failed:', { error: err.message });
    return false;
  }
}

async function dequeueNotification(timeoutSeconds = 5) {
  if (!redisAvailable) return null;
  try {
    const client = getRedisClient();
    const result = await client.brpoplpush(NOTIFICATION_QUEUE, NOTIFICATION_PROCESSING, timeoutSeconds);
    return result ? JSON.parse(result) : null;
  } catch (err) {
    return null;
  }
}

async function acknowledgeNotification(notification) {
  if (!redisAvailable) return;
  try {
    const client = getRedisClient();
    await client.lrem(NOTIFICATION_PROCESSING, 1, JSON.stringify(notification));
  } catch {}
}

async function requeueNotification(notification) {
  if (!redisAvailable) return;
  try {
    const client = getRedisClient();
    await client.lrem(NOTIFICATION_PROCESSING, 1, JSON.stringify(notification));
    await client.lpush(NOTIFICATION_QUEUE, JSON.stringify(notification));
  } catch {}
}

module.exports = { getRedisClient, isRedisAvailable, enqueueNotification, dequeueNotification, acknowledgeNotification, requeueNotification, NOTIFICATION_QUEUE };
