const swaggerJSDoc = require('swagger-jsdoc');
const env = require('../config/env');

module.exports = swaggerJSDoc({
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'PeopleSphere HRMS API',
      version: '1.0.0',
      description:
        'Production-grade PeopleSphere HRMS backend covering Auth, Employees & Org Chart, Attendance, Timesheets & Shifts, Leave & Holidays, Payroll & Statutory, Expenses & IT Assets, Onboarding & Exit, Recruitment, Performance & 360 Feedback, Tasks, Documents & LMS, Helpdesk & Announcements, Notifications, Reports & Analytics, and Settings.',
    },
    servers: [
      { url: `${env.appUrl}${env.apiPrefix}`, description: 'Configured API server' },
      { url: 'https://api.peoplesphere.local/v1', description: 'Production default' },
    ],
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      },
    },
    security: [{ bearerAuth: [] }],
  },
  apis: ['./src/routes/*.js', './src/modules/**/*.routes.js'],
});
