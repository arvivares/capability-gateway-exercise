export const config = {
  port: parseInt(process.env.PORT || '3000', 10),
  mongodbUri: process.env.MONGODB_URI || 'mongodb://localhost:27017/capability-gateway',
  jwtSecret: process.env.JWT_SECRET || 'dev-secret-do-not-use-in-production',
};
