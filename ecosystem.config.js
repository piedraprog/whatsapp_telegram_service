module.exports = {
  apps: [
    {
      name: 'whatsapp_api',
      cwd: '/home/drapie/proyectos/whatsapp_telegram_service',
      script: 'bun',
      args: 'run start:dev',
      interpreter: '',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      error_file: '/home/rifa_user/logs/whatsapp-api.err.log',
      out_file: '/home/rifa_user/logs/whatsapp-api.out.log',
      merge_logs: true,
      autorestart: true,
    },
  ],
};
