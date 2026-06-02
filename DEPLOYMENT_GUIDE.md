# Deployment Guide - Frontend & Backend

## Overview

This guide covers deploying both the **Prophet Model ML Dashboard** (frontend) and **FastAPI Backend** for production environments.

- **Frontend**: React + Vite → GitHub Pages (static hosting)
- **Backend**: FastAPI + Python → Docker container

---

## Part 1: Frontend Deployment to GitHub Pages

### Prerequisites
- Git configured with GitHub credentials
- Node.js 18+ installed
- Main branch protection disabled or PR reviews complete

### Step 1: Merge PR to Main

```bash
# From your feature branch
git checkout agents/code-review-suggestions-plan-agent
git pull origin agents/code-review-suggestions-plan-agent

# Create/Review PR (if not already created)
# Then merge via GitHub UI or:
gh pr merge 1 --squash --auto
```

### Step 2: Enable GitHub Pages

1. Go to https://github.com/bakuraj-debug/Prophet-model-ML/settings/pages
2. Under "Build and deployment":
   - Source: **Deploy from a branch**
   - Branch: **gh-pages**
   - Folder: **/ (root)**
3. Click Save

**Note**: GitHub Actions will create the `gh-pages` branch automatically on first deployment.

### Step 3: Verify GitHub Actions Workflow

```bash
# Check workflow status
git log --oneline origin/main | head -5

# View Actions:
# https://github.com/bakuraj-debug/Prophet-model-ML/actions
```

On next push to `main`, the workflow `deploy-frontend.yml` will:
1. ✅ Checkout code
2. ✅ Install dependencies
3. ✅ Build with `npm run build`
4. ✅ Deploy to GitHub Pages (`gh-pages` branch)

### Step 4: Access Frontend

```
Frontend URL: https://bakuraj-debug.github.io/Prophet-model-ML/
```

Wait 2-3 minutes after workflow completes for DNS propagation.

### Troubleshooting Frontend

**Build fails**: Check dashboard/package.json and package-lock.json
```bash
cd dashboard
npm ci
npm run build
```

**GitHub Pages not activating**: 
- Confirm `gh-pages` branch exists
- Wait 5 minutes and refresh Settings → Pages

**Blank page on load**:
- Check browser console for CORS errors
- Verify VITE_API_URL in GitHub Actions secrets
- See backend configuration below

---

## Part 2: Backend Deployment with Docker

### Prerequisites
- Docker & Docker Compose installed
- Python 3.11+ (for local testing)
- Server/VM with Docker support (VPS, AWS EC2, Azure VM, etc.)

### Step 1: Build Docker Image Locally

```bash
# Clone repo
git clone https://github.com/bakuraj-debug/Prophet-model-ML.git
cd Prophet-model-ML

# Build image
docker build -t prophet-api:latest .

# Test locally
docker run -p 8000:8000 prophet-api:latest
```

Visit: http://localhost:8000/docs (Swagger UI)

### Step 2: Deploy with Docker Compose (Local)

```bash
# Create .env file for local development
cat > .env << EOF
PYTHONUNBUFFERED=1
ENVIRONMENT=development
VITE_API_URL=http://localhost:8000
EOF

# Start all services
docker-compose up -d

# Verify services
docker-compose ps

# Check logs
docker-compose logs -f api
```

Access:
- Frontend: http://localhost:3000
- Backend API: http://localhost:8000
- API Docs: http://localhost:8000/docs

### Step 3: Deploy to Production Server

#### Option A: Manual Docker Deployment

```bash
# SSH to your server
ssh user@your-server.com

# Clone repo
git clone https://github.com/bakuraj-debug/Prophet-model-ML.git
cd Prophet-model-ML

# Create production .env
cat > .env << EOF
PYTHONUNBUFFERED=1
ENVIRONMENT=production
VITE_API_URL=https://api.yourdomain.com
EOF

# Build on server (or pull pre-built image from Docker Hub)
docker build -t prophet-api:latest .

# Run with Docker Compose (production)
docker-compose -f docker-compose.yml up -d --no-build

# Verify
docker ps | grep prophet
curl http://localhost:8000/health
```

#### Option B: GitHub Actions Docker Build (Recommended)

The workflow `.github/workflows/deploy-backend.yml` automates this:

```yaml
# Triggers on push to main or manual workflow_dispatch
# Builds Docker image and uploads artifacts
```

Steps:
1. Commit changes to `main`
2. Workflow builds Docker image
3. Download artifact from Actions
4. On server: `docker load < prophet-api-latest.tar.gz`
5. Run: `docker-compose up -d`

### Step 4: Configure Reverse Proxy (Nginx)

```nginx
# /etc/nginx/sites-available/default

upstream prophet_api {
    server localhost:8000;
}

server {
    listen 80;
    server_name api.yourdomain.com;

    location / {
        proxy_pass http://prophet_api;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /health {
        access_log off;
        proxy_pass http://prophet_api;
    }
}
```

Reload Nginx:
```bash
sudo nginx -t
sudo systemctl reload nginx
```

### Step 5: Enable SSL/TLS (Let's Encrypt)

```bash
# Install Certbot
sudo apt-get install certbot python3-certbot-nginx

# Generate certificate
sudo certbot certonly --nginx -d api.yourdomain.com

# Auto-renew
sudo systemctl enable certbot.timer
```

### Step 6: Setup Monitoring & Logs

```bash
# View API logs
docker-compose logs -f api

# Setup log rotation
cat > /etc/logrotate.d/prophet << EOF
/app/logs/*.log {
    daily
    rotate 7
    compress
    delaycompress
    notifempty
    create 0640 root root
    sharedscripts
}
EOF

# Health check endpoint
curl http://api.yourdomain.com/health
```

---

## Integration: Frontend ↔ Backend

### Update Frontend API URL

**Local Development**:
```bash
cd dashboard
echo "VITE_API_URL=http://localhost:8000" > .env.local
npm run dev
```

**Production (GitHub Pages)**:
```bash
# Push secret to GitHub
gh secret set VITE_API_URL --body "https://api.yourdomain.com"

# GitHub Actions will use it during build
```

---

## Monitoring & Troubleshooting

### Health Checks

```bash
# Backend health
curl https://api.yourdomain.com/health

# Docker container status
docker ps | grep prophet
docker stats prophet_api

# Logs
docker logs -f prophet_api
docker-compose logs -f
```

### Common Issues

| Issue | Solution |
|-------|----------|
| 502 Bad Gateway | Verify backend is running: `docker ps` |
| CORS errors | Check VITE_API_URL matches frontend origin |
| Database not initializing | Check volume mount: `docker inspect prophet_api` |
| High memory usage | Check Prophet model size, scale workers |

### Rollback

```bash
# Previous Docker image
docker-compose pull
docker-compose up -d

# Or specific version
docker run -p 8000:8000 prophet-api:v1.0
```

---

## CI/CD Pipeline Summary

### On `git push origin main`:

**Frontend Workflow** (`.github/workflows/deploy-frontend.yml`):
1. Build React app with Vite
2. Generate static files → `dist/`
3. Deploy to GitHub Pages branch
4. Live at: https://bakuraj-debug.github.io/Prophet-model-ML/

**Backend Workflow** (`.github/workflows/deploy-backend.yml`):
1. Build Docker image
2. Tag with commit hash
3. Upload artifacts to Actions
4. Manual deployment to server

---

## Next Steps

- [ ] Merge PR #1 to main
- [ ] Enable GitHub Pages (Settings → Pages)
- [ ] Verify frontend deployment workflow
- [ ] Deploy backend to your server
- [ ] Configure domain DNS
- [ ] Setup SSL certificate
- [ ] Test end-to-end integration
- [ ] Monitor for 72 hours post-deployment

---

## Support

For issues or questions:
1. Check workflow logs: https://github.com/bakuraj-debug/Prophet-model-ML/actions
2. Review Docker logs: `docker-compose logs -f`
3. Check GitHub Pages status: Repository Settings → Pages

