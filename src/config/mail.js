const nodemailer = require('nodemailer');
const env = require('./env');

const auth = env.mail.user ? { user: env.mail.user, pass: env.mail.pass } : undefined;

const transporter = nodemailer.createTransport({
  host: env.mail.host,
  port: env.mail.port,
  secure: env.mail.secure,
  auth,
});

module.exports = transporter;
