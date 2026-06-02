# IMPLEMENTATION CHECKLIST

## Phase 1: Setup (15 minutes)

### Environment Variables
- [ ] Copy `.env.example` to `.env.development`
- [ ] Copy `.env.example` to `.env.staging`
- [ ] Copy `.env.example` to `.env.production`
- [ ] Set `VITE_API_URL` for each environment
- [ ] Verify no `localhost` in production `.env`

### File Placement
- [ ] Copy `config.ts` to `src/config.ts`
- [ ] Copy `useForecastAPI.ts` to `src/useForecastAPI.ts`
- [ ] Copy `ErrorBoundary.tsx` to `src/components/ErrorBoundary.tsx`

### Verify Setup
- [ ] `npm run dev` starts without errors
- [ ] No console errors in browser DevTools
- [ ] `getConfig()` shows correct API URL

---

## Phase 2: ErrorBoundary (5 minutes)

### Update Entry Point
- [ ] Edit `src/App.jsx` or `src/main.jsx`
- [ ] Add import: `import { ErrorBoundary } from './components/ErrorBoundary';`
- [ ] Wrap app content: `<ErrorBoundary><App /></ErrorBoundary>`
- [ ] Test: No console warnings about ErrorBoundary

### Verify ErrorBoundary Works
- [ ] Dashboard still displays normally
- [ ] ErrorBoundary doesn't interfere with normal operation

---

## Phase 3: Update PredictiveIntelligencePlatform.jsx (20 minutes)

### Remove Old Code
- [ ] Delete `fetchForecast` function (lines 95-124)
- [ ] Delete `getResampledData` function (lines 132-271)
- [ ] Remove `setData` state initialization (line 34)
- [ ] Delete line 273: `const chartData = getResampledData();`

### Add New Imports
- [ ] Add: `import { useForecastAPI, useResampledData } from '../useForecastAPI';`
- [ ] Add: `import { useMemo } from 'react';`

### Add New Hooks
At the top of component function, add:
```jsx
const { data, loading, error, fetchForecast } = useForecastAPI();
const resampleData = useResampledData(data, granularity, targetCi);
const chartData = useMemo(
  () => resampleData(),
  [resampleData, granularity, data, targetCi]
);
```

### Update Effects
- [ ] Replace `useEffect` for `selectedApp` with new version
- [ ] Remove dependency on old `fetchForecast`
- [ ] Update: `useEffect(() => { fetchForecast(selectedApp); }, [selectedApp, fetchForecast]);`

### Update State References
- [ ] Keep existing state: `status`, `metadata`, `selectedPoint`, `selectedApp`, etc.
- [ ] Remove: Old `data` state (now from hook)
- [ ] Keep: `error` state name matches or update references
- [ ] Keep: `loading` state name matches or update references

### Verify All References Updated
- [ ] `data.history` still accessible
- [ ] `data.forecast` still accessible
- [ ] `loading` boolean still works
- [ ] `error` string still displays
- [ ] `fetchForecast` still callable

---

## Phase 4: Testing (30 minutes)

### Local Development
- [ ] `npm run dev` starts without errors
- [ ] Dashboard loads and displays data
- [ ] No console warnings or errors
- [ ] DevTools React profiler shows no excessive re-renders

### API Functionality
- [ ] Click "Refresh Forecast" button works
- [ ] Changing app dropdown updates chart
- [ ] Chart displays data correctly
- [ ] Stats cards (KPIs) update with correct values

### Network Testing
- [ ] Open DevTools Network tab
- [ ] Change app dropdown rapidly
- [ ] Verify old requests are CANCELLED (red X)
- [ ] Verify only latest response is processed

### Performance Testing
- [ ] Hover over chart multiple times
- [ ] Monitor React DevTools Profiler
- [ ] Verify chart doesn't re-render unnecessarily
- [ ] Compare before/after: Should be 50-90% fewer renders

### Error Handling
- [ ] Open DevTools Network tab
- [ ] Set network to "Offline"
- [ ] Click "Refresh Forecast"
- [ ] Verify shows "Retrying..." message
- [ ] Set network to "Online"
- [ ] Verify recovers automatically

### Error Boundary
- [ ] In browser console, run: `throw new Error('test')`
- [ ] Verify graceful error UI appears
- [ ] Click "Try Again" button
- [ ] Verify dashboard recovers

---

## Phase 5: Deployment (Staging First)

### Build Staging
```bash
export VITE_API_URL=https://forecast-api-staging.company.internal
npm run build
npm run preview
```

- [ ] Build succeeds without errors
- [ ] No build warnings
- [ ] `dist/` folder created
- [ ] Preview works and loads dashboard

### Test Staging
- [ ] Deploy to staging environment
- [ ] Dashboard loads from staging URL
- [ ] Can fetch forecast from staging API
- [ ] Retry logic works with staging endpoint
- [ ] Error handling works

### Build Production
```bash
export VITE_API_URL=https://forecast-api.company.com
npm run build
```

- [ ] Build succeeds without errors
- [ ] No `localhost` in build output: `grep -r "localhost" dist/`
- [ ] No `127.0.0.1` in build output: `grep -r "127.0.0.1" dist/`

### Deploy Production
- [ ] Set environment variable on server
- [ ] Deploy `dist/` folder
- [ ] Verify API endpoint is correct in browser
- [ ] Test forecast data loads
- [ ] Test retry logic

---

## Phase 6: Monitoring (Ongoing)

### Error Tracking
- [ ] Set up Sentry/DataDog integration (optional)
- [ ] Monitor for ErrorBoundary errors
- [ ] Check console for AbortController warnings

### Performance Monitoring
- [ ] Monitor API latency
- [ ] Track retry rate
- [ ] Monitor error rate

### Documentation
- [ ] Update runbook with new config vars
- [ ] Document environment variables for ops
- [ ] Create troubleshooting guide

---

## Rollback Plan (If Needed)

If issues occur:

```bash
# 1. Revert files
git checkout src/components/PredictiveIntelligencePlatform.jsx
git checkout src/App.jsx

# 2. Remove new files
rm src/config.ts src/useForecastAPI.ts src/components/ErrorBoundary.tsx
rm .env.* (or just revert)

# 3. Rebuild
npm run build

# 4. Deploy
# (deploy original dist folder)
```

**Rollback time:** < 5 minutes

- [ ] Rollback plan documented
- [ ] Previous version tagged in git
- [ ] Quick deploy process available

---

## Sign-Off

### Development
- [ ] Code review completed
- [ ] Tests pass locally
- [ ] No console errors

### QA/Staging
- [ ] All functionality verified
- [ ] Performance baseline established
- [ ] Error cases tested

### DevOps/Ops
- [ ] Environment variables configured
- [ ] Deployment process updated
- [ ] Monitoring configured
- [ ] Runbook updated

### Launch
- [ ] All sign-offs complete
- [ ] Ready for production deployment
- [ ] Stakeholders notified

---

## Notes

### Common Issues & Fixes

**Issue: "VITE_API_URL not found"**
- Fix: Run `export VITE_API_URL=...` before `npm run build`

**Issue: Chart doesn't update**
- Fix: Check browser DevTools Network - verify requests succeed
- Check: `getConfig()` returns correct URL

**Issue: AbortError in console**
- Normal: Happens when requests are cancelled (expected behavior)

**Issue: Memory growing over time**
- Check: Run on older version to compare
- Check: Verify cleanup code is present in `useForecastAPI.ts`

**Issue: "Production build with localhost"**
- Fix: Check environment variable before build
- Fix: Run: `VITE_API_URL=<production-url> npm run build`

---

## Timeline

| Phase | Task | Time | Status |
|-------|------|------|--------|
| 1 | Setup & files | 15 min | - |
| 2 | ErrorBoundary | 5 min | - |
| 3 | Component update | 20 min | - |
| 4 | Local testing | 30 min | - |
| 5 | Staging deploy | 30 min | - |
| 6 | Production deploy | 15 min | - |
| **Total** | | **115 min** (1.9 hrs) | - |

---

## Success Criteria

✅ **Code Quality**
- No console errors or warnings
- Network requests properly cancelled
- Memory usage stable

✅ **Functionality**
- All dashboard features work
- API calls succeed
- Error recovery works

✅ **Performance**
- Chart interaction smooth
- Hover response < 5ms
- Render time < 100ms

✅ **Reliability**
- Retry logic works
- Error boundary catches errors
- No memory leaks
- Clean unmount

✅ **Deployment**
- Builds without warnings
- No hardcoded endpoints
- Works in staging & production

---

## Completion Sign-Off

- [ ] All checklist items complete
- [ ] Testing verified passing
- [ ] Ready for production
- [ ] Team approved

**Date Completed:** _______________  
**Verified By:** _______________  
**Approved For Production:** _______________

---

**Good luck with the deployment! 🚀**
