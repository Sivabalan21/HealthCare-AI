'use strict';
const { PrismaClient } = require('@prisma/client');
const logger = require('./logger');
const prisma = new PrismaClient({ log: [{ level: 'error', emit: 'event' }] });
prisma.$on('error', (e) => logger.error('Prisma error:', { message: e.message }));
module.exports = { prisma };
