#!/bin/bash

echo "⚠️  ¿Estás seguro de que quieres resetear la base de datos? (y/N)"
read -r response

if [[ "$response" =~ ^([yY][eE][sS]|[yY])$ ]]; then
    echo "🗑️  Eliminando volúmenes de Docker..."
    docker-compose down -v
    
    echo "🔄 Recreando base de datos..."
    docker-compose up -d postgres
    
    echo "⏳ Esperando que PostgreSQL esté listo..."
    sleep 15
    
    echo "✅ Base de datos reseteada correctamente!"
else
    echo "❌ Operación cancelada."
fi 