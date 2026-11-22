import Joi from 'joi';

export const environmentValidationSchema = Joi.object({
  CORS_ORIGIN: Joi.string().required(),
  MONGODB_DATABASE: Joi.string().min(1).required(),
  MONGODB_URI: Joi.string()
    .uri({ scheme: ['mongodb', 'mongodb+srv'] })
    .required(),
  PORT: Joi.number().port().default(3000),
});
