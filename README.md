# KioskoPOS — Punto de Venta e Inventario Multi-Comercio

Aplicación web SaaS B2B moderna inspirada en la agilidad de **Wink POS**, diseñada para bodegas, abastos, licorerías, minimarkets y comercializadoras.

## Características Principales

- **Arquitectura Multi-Tenant (Supabase + RLS)**: Cada usuario posee y gestiona únicamente su comercio (`store_id`) con aislamiento estricto mediante Row Level Security.
- **Onboarding Guiado + Branding Dinámico**: Subida de logo (Supabase Storage), datos fiscales, moneda principal y **moneda dual con tasa de cambio opcional** visibles en sidebar, POS y tickets.
- **Dashboard Ejecutivo**: KPIs en tiempo real (Ventas del Día, Ganancia Neta Estimada, Total Productos, Alertas de Stock Bajo), gráfico de 7 días (Recharts) y reposición rápida de stock.
- **Catálogo e Inventario (Wink POS)**: Vista de tabla/cuadrícula, precios inteligentes bidireccionales (`Costo ↔ % Margen ↔ Precio de Venta`), **Precio al Mayor automático**, escáner de código de barras por cámara (`html5-qrcode`) o lector USB, y **Kardex completo** (`inventory_movements`).
- **Punto de Venta (Caja Rápida)**: 2 columnas (65% / 35%), autofocus para pistola lectora, descuentos globales (`$` o `%`), cálculo de vuelto en efectivo, ventas a **Crédito / Fiado**, **Impresión Térmica 80mm (`@media print`)** y envío de ticket por **WhatsApp**.
- **Clientes y Cuentas por Cobrar (Fiados)**: CRUD completo, límite de crédito, registro de abonos e historial cronológico.

## Puesta en Marcha

### 1. Instalar dependencias
```bash
npm install
```

### 2. Configurar Supabase (Producción Multi-Tenant)
1. Crea un proyecto en [Supabase](https://supabase.com).
2. Abre el **SQL Editor** en tu proyecto y ejecuta completo el archivo [`supabase/schema.sql`](./supabase/schema.sql). Esto crea todas las tablas, índices, políticas RLS estrictas y el bucket de Storage `kioskopos-assets`.
3. Copia `.env.example` a `.env` y coloca tus credenciales:
   ```env
   VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
   VITE_SUPABASE_ANON_KEY=tu-anon-key
   ```

> **Modo Demostración Local**: Si aún no configuras `.env`, KioskoPOS te permite probar todas las pantallas y funciones inmediatamente en Modo Demostración Local (persistido en el navegador).

### 3. Ejecutar en desarrollo
```bash
npm run dev
```

### 4. Compilar para producción
```bash
npm run build
```
