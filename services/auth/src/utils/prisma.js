'use strict';

const { PrismaClient } = require('@prisma/client');
const logger = require('./logger');

let prisma = new PrismaClient({
  log: [
    { level: 'error', emit: 'event' },
    { level: 'warn', emit: 'event' },
  ],
});

if (process.env.NODE_ENV === 'production') {
  prisma = prisma
} else {
  if (!global.prisma) {
    global.prisma = prisma
  }
  prisma = global.prisma;
}

prisma.$on('error', (e) => {
  logger.error('Prisma error:', { message: e.message, target: e.target });
});

prisma.$on('warn', (e) => {
  logger.warn('Prisma warning:', { message: e.message, target: e.target });
});

async function checkDatabaseConnection() {
  try {
    await prisma.$connect();
    await prisma.$queryRaw`SELECT 1`;
    console.log('PostgreSQL database connected');
    return true;
  } catch (error) {
    console.error('PostgreSQL database connection failed');
    console.error(error);
    return false;
  }
}

module.exports = { prisma , checkDatabaseConnection};

// npx prisma migrate dev --name init -> execute for auto creation of tables