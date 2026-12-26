import express from 'express'
import { api } from './app.ts'
const app = api(process.env)
app.use(express.static('dist'))
app.listen(Number(process.env.PORT) || 3000, process.env.HOST || '127.0.0.1', () =>
  console.log('Minary Tracker prêt'),
)
