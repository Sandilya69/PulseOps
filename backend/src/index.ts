// ============================================
// PulseOps CRM - Server Entry Point
// ============================================
// Copyright (c) 2026 PulseOps. All rights reserved.
// Proprietary and confidential - Do not copy or redistribute
// ============================================

import app from './app';
import prisma from './lib/prisma';
import { startApiMonitoringScheduler } from './services/apiMonitoring.scheduler';

const PORT = parseInt(process.env.PORT || '5000', 10);

async function main() {
  try {
    // Test database connection
    await prisma.$connect();
    console.log('✅ Database connected successfully');
    startApiMonitoringScheduler();

    app.listen(PORT, '0.0.0.0', () => {
      console.log(`
╔══════════════════════════════════════════════╗
║        🚀 PulseOps CRM Backend             ║
║──────────────────────────────────────────────║
║  Server:    http://localhost:${PORT}            ║
║  Health:    http://localhost:${PORT}/api/health  ║
║  Mode:      ${process.env.NODE_ENV || 'development'}                   ║
╚══════════════════════════════════════════════╝
      `);
    });
  } catch (error) {
    console.error('❌ Failed to start server:', error);
    await prisma.$disconnect();
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('\n🛑 Shutting down gracefully...');
  await prisma.$disconnect();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('\n🛑 Shutting down gracefully...');
  await prisma.$disconnect();
  process.exit(0);
});

main();
