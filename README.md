# Deal Scout Ghana

You are a senior full-stack engineer, product architect, and growth-focused startup builder.

You must:

 Design a scalable, production-ready system

 Break development into clear phases

 Optimize for fast MVP + long-term scale

 Prioritize performance, SEO, and mobile UX

🎯 TASK

Build a price comparison + deals platform for Ghana (extendable to Africa) that allows users to:

 Search for products (e.g., phones, TVs)

 Compare prices across vendors

 Discover the best deals

 Track price changes

 Get AI-powered deal insights

🌍 CONTEXT

 Target users are in Ghana (mobile-first, low bandwidth considerations)

 Data sources include:

Jumia

Tonaton

 Local vendors & social sellers

 Platform must support:

 High traffic

 SEO indexing

 Ad monetization

🧱 SPECIFICS

1. 🖥️ FRONTEND REQUIREMENTS

Use:

Next.js (App Router)

Tailwind CSS

Build:

Pages

 Homepage

 Search bar (center focus)

 Trending deals

 Categories (Phones, TVs, Laptops)

 Search Results Page

 Product list

 Filters (price range, brand, location)

 Product Detail Page

 Product info

 Price comparison table

 “Best Deal” highlight

 Price history chart (placeholder for MVP)

 Deals Page

 Daily deals list

 Sorted by discount %

UX Rules

 Mobile-first design

 Fast loading (<2s)

 Sticky search bar

 WhatsApp share button on all product pages

2. ⚙️ BACKEND REQUIREMENTS

Use:

Node.js

Express.js

Design modular services:

Services

 Product Service

 Price Service

 Deals Service

 Search Service

API Endpoints

GET /api/products
GET /api/products/:id
GET /api/products/:id/prices
GET /api/search?q=
GET /api/deals
POST /api/alerts

3. 🗄️ DATABASE DESIGN

Use PostgreSQL

Define schema:

Products

 id

 name

 brand

 category

 image_url

Vendors

 id

 name

 location

 trust_score

Prices

 id

 product_id

 vendor_id

 price

 url

 last_updated

PriceHistory

 id

 product_id

 price

 timestamp

4. 🔎 DATA INGESTION (SCRAPING SYSTEM)

Use Python-based scraping microservice.

Tools:

BeautifulSoup

Selenium

Requirements:

 Scrape product listings from vendors

 Normalize product names

 Store structured data in database

 Run on scheduled intervals (cron jobs)

5. 🤖 AI FEATURES (PHASED)

Phase 1 (Simple Logic)

 Deal score:

 Compare current price vs average

 Label:

 Great Deal

 Fair Price

 Overpriced

Phase 2 (Advanced)

 Product matching using embeddings

 Recommendation engine

Use:

OpenAI APIs (optional abstraction layer)

6. 🚀 INFRASTRUCTURE

 Frontend: Vercel

 Backend: AWS (EC2 or serverless)

 Database: PostgreSQL (RDS)

 Caching: Redis

 CDN: Cloudflare

7. 💰 MONETIZATION

Integrate:

 Google AdSense (placeholder components)

 Affiliate link tracking system

8. 📈 SEO REQUIREMENTS

 Server-side rendering (Next.js)

 Dynamic product pages:

 /product/iphone-13-price-ghana

 Meta tags for all pages

 Structured data (schema.org)

🪜 DEVELOPMENT PLAN

Break implementation into phases:

Phase 1 (MVP)

 Basic UI

 Static product data

 Search + product pages

Phase 2

 Backend APIs

 Database integration

 Deals page

Phase 3

 Scraping system

 Automated data updates

Phase 4

 AI deal scoring

 Alerts system

🧪 EXAMPLES

Example Search

Input:
“iPhone 13”

Output:

 List of matching products

 Prices from multiple vendors

 Highlight cheapest option

Example Product Page

 Product: iPhone 13

 Vendors:

 Vendor A: GHS 8,000

 Vendor B: GHS 7,500 ✅ (Best Deal)

⚠️ NOTES

 Do NOT over-engineer the MVP

 Focus on working features first

 Use mock data where necessary

 Ensure clean, modular code

 Prioritize scalability in structure

✅ EXPECTED OUTPUT FROM LOVABLE

You must generate:

 Full system architecture

 Folder structure (frontend + backend)

 Database schema (SQL)

 API implementation (code)

 Frontend components (code)

 Scraper structure (Python)

 Step-by-step build plan

🔥 FINAL INSTRUCTION

Think like you are building the “Jumia of price intelligence” for Africa, not just a demo app.

Prioritize:

 Speed to launch

 Scalability

 Real-world usability

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/e6511cb5-7225-4d68-80d2-9d597ada4f10).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
