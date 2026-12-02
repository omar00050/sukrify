module.exports = {
  apps: [
    {
      name: "sokra",
      cwd: "/var/www/sokra",
      script: "node_modules/tsx/dist/cli.mjs",
      args: "server.ts",
      interpreter: "node",
      exec_mode: "fork",
      instances: 1,
      autorestart: true,
      max_memory_restart: "900M",
      kill_timeout: 8000,
      time: true,
      env: {
        NODE_ENV: "production",
      },
    },
  ],
};
