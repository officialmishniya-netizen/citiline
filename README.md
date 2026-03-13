# Citiline Advertising Management & FBR Invoicing

A complete full-stack business management and FBR Digital Invoicing web application for Citiline Advertising.

## Features
- **Dashboard**: Real-time business analytics and recent invoice tracking.
- **Customer Management**: Full CRM with outstanding balance tracking and account statements.
- **Sales Tax Invoicing**: Professional invoice generation with auto-calculations.
- **FBR Integration**: Automated submission to FBR PRAL API v1.12 with QR code generation.
- **Ledger System**: Complete financial records with running balance and DR/CR indicators.
- **Authentication**: Secure login system for authorized staff.

## Tech Stack
- **Backend**: Node.js, Express.
- **Database**: PostgreSQL (Railway).
- **Frontend**: Pure HTML5, CSS3, Vanilla JavaScript.

## Installation & Setup

### Local Setup
1. Clone the repository.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Create a `.env` file based on `.env.example` and add your `DATABASE_URL`.
4. Start the server:
   ```bash
   node server.js
   ```
5. Default Login: `admin` / `admin123`

### Deployment to Railway
1. Push your code to GitHub.
2. Link your GitHub repo to a new Project on [Railway.app](https://railway.app).
3. Add a PostgreSQL database to your Railway project.
4. Railway will automatically inject `DATABASE_URL`. Ensure you also add `PORT=3000` and a `SESSION_SECRET` in the Variables tab.
5. In your FBR IRIS 2.0 dashboard, whitelist the static outbound IP of your Railway service.

## FBR Integration Steps
1. Get your Sandbox/Production token from FBR IRIS 2.0.
2. In the application, go to **Settings > FBR API Settings**.
3. Paste the token and select the environment.
4. Click **Test Connection** to verify.
5. Once connected, use the **Save & Submit to FBR** button on the New Invoice page.

## License
Proprietary - Citiline Advertising.
