export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'CareMatch API',
    version: '1.0.0',
    description: 'Patient-caregiver matching and booking API.',
  },
  servers: [{ url: 'http://localhost:4000' }],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
  },
  paths: {
    '/api/health': {
      get: { summary: 'Check API health', responses: { '200': { description: 'API is ready' } } },
    },
    '/api/auth/register': {
      post: {
        summary: 'Register a patient or caregiver',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { type: 'object', required: ['name', 'email', 'password', 'role', 'city'], properties: {
            name: { type: 'string' }, email: { type: 'string', format: 'email' }, password: { type: 'string', minLength: 8 },
            role: { type: 'string', enum: ['patient', 'caregiver'] }, city: { type: 'string' },
          } } } },
        },
        responses: { '201': { description: 'Account created' }, '409': { description: 'Email is already registered' } },
      },
    },
    '/api/auth/login': {
      post: { summary: 'Sign in', responses: { '200': { description: 'JWT and account profile' }, '401': { description: 'Invalid credentials' } } },
    },
    '/api/caregivers': {
      get: {
        summary: 'Find available caregivers',
        parameters: [
          { name: 'city', in: 'query', required: true, schema: { type: 'string' } },
          { name: 'date', in: 'query', required: true, schema: { type: 'string', format: 'date-time' } },
          { name: 'durationHours', in: 'query', schema: { type: 'integer', default: 2 } },
          { name: 'skills', in: 'query', schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Available caregivers ranked by skill match' } },
      },
    },
    '/api/bookings': {
      get: {
        summary: 'List bookings for the authenticated role',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Bookings' } },
      },
      post: {
        summary: 'Create a patient booking request',
        security: [{ bearerAuth: [] }],
        responses: { '201': { description: 'Booking created and caregiver notified' }, '409': { description: 'Caregiver is no longer available' } },
      },
    },
    '/api/bookings/{id}/status': {
      patch: {
        summary: 'Accept, reject, cancel, or complete a booking',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Booking updated' }, '403': { description: 'Status transition is not allowed' } },
      },
    },
    '/api/admin/summary': {
      get: {
        summary: 'Get admin dashboard metrics',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Marketplace metrics, transactions, and failed jobs' } },
      },
    },
    '/api/admin/users': {
      get: {
        summary: 'List patient or caregiver accounts',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Marketplace users' } },
      },
    },
    '/api/admin/caregivers/{id}/status': {
      patch: {
        summary: 'Activate, pause, or review a caregiver account',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Caregiver status updated' }, '404': { description: 'Caregiver not found' } },
      },
    },
    '/api/admin/transactions': {
      get: {
        summary: 'List recent transactions',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Transaction history' } },
      },
    },
  },
};
