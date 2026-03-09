module.exports = {
  apps: [
    {
      name: 'whatsapp-api',
      script: 'dist/main.js',
      interpreter: 'bun',
      env: {
        NODE_ENV: 'production',
        MSG_PACKR_NO_EXTRACT: '1',
        BUN_CONFIG_NO_AVX: '1',
        NEST_CLI_BUILDER: 'tsc',
      },
      // Optimization and stability
      max_memory_restart: '1G',
      exp_backoff_restart_delay: 100,
      watch: false,
      merge_logs: true,
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
    },
  ],
};
