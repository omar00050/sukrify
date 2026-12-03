module.exports = {
  apps: [
    {
      name: "sukrify",
      cwd: "/var/www/sukrify",
      script: "dist-server/server.cjs",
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
