#!/bin/bash

echo "🚀 Iniciando PostgreSQL y pgAdmin..."
docker-compose up -d postgres pgadmin

echo "⏳ Esperando que PostgreSQL esté listo..."
sleep 10

echo "✅ Base de datos iniciada correctamente!"
echo "📊 PostgreSQL: localhost:5432"
echo "🔧 pgAdmin: http://localhost:5050"
echo "   Email: admin@whatsapp.com"
echo "   Password: admin123" 