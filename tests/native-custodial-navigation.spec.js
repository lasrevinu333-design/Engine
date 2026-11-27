const {installSyntheticNavigationVaultFixture}=require('./helpers/synthetic-navigation-vault.cjs');
const { existsSync, readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { expect, test } = require('./helpers/isolated-browser-test.cjs');

const output = '/build/batch-0b-shell-browser/custodial';
const outputDirectory = resolve(__dirname, '..', output.slice(1));
test.beforeEach(async({page})=>{await page.addInitScript(installSyntheticNavigationVaultFixture);});
const modules = [
  ['messages.html', '?hub=employee', 'Memphis Messenger'],
  ['employee-schedule.html', '?hub=employee', 'My Schedule'],
  ['events.html', '?hub=employee', 'Upcoming Events'],
  ['employee-feedback.html', '?hub=employee', 'Program Feedback'],
  ['supply-coming-soon.html', '', 'Supplies — coming soon'],
];

test.beforeAll(() => {
  for (const [file] of modules) {
    if (!existsSync(resolve(outputDirectory, file))) {
      throw new Error(`Missing compiled Custodial fixture ${file}. Run npm run build:batch-0b:browser-fixtures.`);
    }
  }
  expect(readFileSync(resolve(outputDirectory, 'memphis-ui.js'), 'utf8'))
    .toContain('nativeCustodialHome ? "./index.html"');
});

test('protected Custodial lock and Home show the current enrolled employee with the five approved Home choices', async ({ page }) => {
  await page.addInitScript(({ deviceId, credential, seal }) => {
    const principal={schema_version:'custodial-protected-principal.v1',device_id:deviceId,employee_id:'00000000-0000-4000-8000-000000000809',credential_id:'00000000-0000-4000-8000-000000000810',credential_operation_id:'00000000-0000-4000-8000-000000000811',assignment_epoch:1,installation_seal:seal,enrolled_at:'2026-08-01T00:00:00.000Z'};
    window.__testInstallNavigationVault({deviceId,credential,seal,principal});
    const installationRecord = JSON.stringify({
      schema_version: 1,
      credential,
      device_id: deviceId,
      installation_seal: seal,
      enrolled_at: '2026-08-01T00:00:00.000Z',
      migrated_from_credential_only_state: false,principal,
    });
    localStorage.setItem(
      'capacitor-storage_memphis_zoo_custodial_installation_record_v1',
      JSON.stringify(installationRecord),
    );
    for (const key of ['memphisAssignedDeviceId', 'mz_scan_device_id', 'mz_employee_hub_device_id']) {
      localStorage.setItem(key, deviceId);
    }
    localStorage.setItem('memphisZooCustodialInstallationSeal', seal);
    sessionStorage.removeItem('mz_custodial_phone_unlocked_since_wake_v1');
  }, {
    deviceId: 'KIOSK_08',
    credential: 'native-lock-protected-device-credential',
    seal: 'native-lock-installation-seal',
  });
  await page.route('https://memphis-zoo-mcp.onrender.com/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    const data = pathname === '/device-auth/status'
      ? { authenticated: true, canonical_device_id: 'KIOSK_08', device_id: 'KIOSK_08', employee_name: 'Karen Robinson',employee_id:'00000000-0000-4000-8000-000000000809',credential_id:'00000000-0000-4000-8000-000000000810',assignment_epoch:1, employee_role: 'staff' }
      : {};
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, data }) });
  });

  await page.goto(`${output}/index.html`);
  await expect(page.locator('#phone-lock')).toBeVisible();
  await expect(page.locator('#phone-lock-name')).toHaveText('Karen Robinson');
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.locator('#phone-lock')).toBeHidden();
  await expect(page.locator('#employee-name')).toHaveText('Karen Robinson');
  await expect(page.locator('#employee-role')).toHaveText('Custodian');
  await expect(page.locator('.homeMenu .homeButton')).toHaveCount(5);
  for(const [file,query,label] of modules) {
    await expect(page.getByRole('link',{name:label,exact:true})).toHaveAttribute('href','./'+file+query);
  }
  await expect(page.locator('#time-attendance')).toHaveCount(0);
});

test('protected Custodial wake identifies the assigned employee before a slow network profile returns', async ({ page }) => {
  await page.addInitScript(({ deviceId, credential, seal }) => {
    const profile = {
      authenticated: true,
      canonical_device_id: deviceId,
      device_id: deviceId,
      employee_name: 'Karen Robinson',employee_id:'00000000-0000-4000-8000-000000000809',credential_id:'00000000-0000-4000-8000-000000000810',assignment_epoch:1,
    };
    const principal={schema_version:'custodial-protected-principal.v1',device_id:deviceId,employee_id:'00000000-0000-4000-8000-000000000809',credential_id:'00000000-0000-4000-8000-000000000810',credential_operation_id:'00000000-0000-4000-8000-000000000811',assignment_epoch:1,installation_seal:seal,enrolled_at:'2026-08-01T00:00:00.000Z'};
    window.__testInstallNavigationVault({deviceId,credential,seal,principal});
    const installationRecord = JSON.stringify({
      schema_version: 1,
      credential,
      device_id: deviceId,
      installation_seal: seal,
      enrolled_at: '2026-08-01T00:00:00.000Z',
      migrated_from_credential_only_state: false,principal,
    });
    localStorage.setItem(
      'capacitor-storage_memphis_zoo_custodial_installation_record_v1',
      JSON.stringify(installationRecord),
    );
    for (const key of ['memphisAssignedDeviceId', 'mz_scan_device_id', 'mz_employee_hub_device_id']) {
      localStorage.setItem(key, deviceId);
    }
    localStorage.setItem('memphisZooCustodialInstallationSeal', seal);
    localStorage.setItem(`mz_custodial_home_cache:${encodeURIComponent(JSON.stringify(principal))}`, JSON.stringify({
      schema_version: 'custodial-home-cache.v4',principal,
      device_id: deviceId,
      cached_at: new Date().toISOString(),
      profile,
    }));
    sessionStorage.removeItem('mz_custodial_phone_unlocked_since_wake_v1');
  }, {
    deviceId: 'KIOSK_08',
    credential: 'native-lock-cached-device-credential',
    seal: 'native-lock-cached-installation-seal',
  });
  let releaseStatus;
  const statusCanReturn = new Promise((resolvePromise) => { releaseStatus = resolvePromise; });
  await page.route('https://memphis-zoo-mcp.onrender.com/**', async (route) => {
    if (new URL(route.request().url()).pathname === '/device-auth/status') await statusCanReturn;
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        data: {
          authenticated: true,
          canonical_device_id: 'KIOSK_08',
          device_id: 'KIOSK_08',
          employee_name: 'Karen Robinson',employee_id:'00000000-0000-4000-8000-000000000809',credential_id:'00000000-0000-4000-8000-000000000810',assignment_epoch:1,
        },
      }),
    });
  });

  await page.goto(`${output}/index.html`);
  await expect(page.locator('#phone-lock')).toBeVisible();
  await expect(page.locator('#phone-lock-name')).toHaveText('Karen Robinson');
  releaseStatus();
  await expect(page.locator('#employee-name')).toHaveText('Karen Robinson');
});

for (const [file, query, label] of modules) {
  test(`compiled native Custodial ${file} returns to protected home`, async ({ page }) => {
    await page.addInitScript(({ deviceId, credential, seal }) => {
      const principal={schema_version:'custodial-protected-principal.v1',device_id:deviceId,employee_id:'00000000-0000-4000-8000-000000000809',credential_id:'00000000-0000-4000-8000-000000000810',credential_operation_id:'00000000-0000-4000-8000-000000000811',assignment_epoch:1,installation_seal:seal,enrolled_at:'2026-08-01T00:00:00.000Z'};
    window.__testInstallNavigationVault({deviceId,credential,seal,principal});
    const installationRecord = JSON.stringify({
        schema_version: 1,
        credential,
        device_id: deviceId,
        installation_seal: seal,
        enrolled_at: '2026-08-01T00:00:00.000Z',
        migrated_from_credential_only_state: false,principal,
      });
      localStorage.setItem(
        'capacitor-storage_memphis_zoo_custodial_installation_record_v1',
        JSON.stringify(installationRecord),
      );
      for (const key of ['memphisAssignedDeviceId', 'mz_scan_device_id', 'mz_employee_hub_device_id']) {
        localStorage.setItem(key, deviceId);
      }
      localStorage.setItem('memphisZooCustodialInstallationSeal', seal);
    }, {
      deviceId: 'KIOSK_08',
      credential: 'native-navigation-protected-device-credential',
      seal: 'native-navigation-installation-seal',
    });
    await page.route('https://memphis-zoo-mcp.onrender.com/**', async (route) => {
      const pathname = new URL(route.request().url()).pathname;
      const data = pathname === '/device-auth/status'
        ? { authenticated: true, canonical_device_id: 'KIOSK_08', device_id: 'KIOSK_08', employee_name: 'Karen Robinson',employee_id:'00000000-0000-4000-8000-000000000809',credential_id:'00000000-0000-4000-8000-000000000810',assignment_epoch:1 }
        : (pathname.includes('/events')
          ? []
          : (pathname.includes('/my-day-summary') ? { service_date: '2026-08-02', groups: [] } : {}));
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, data }),
      });
    });
    await page.goto(`${output}/index.html`);
    await page.getByRole('button',{name:'Unlock'}).click();
    await page.getByRole('link',{name:label,exact:true}).click();
    await expect.poll(()=>new URL(page.url()).pathname).toBe(output+'/'+file);
    const back = file === 'messages.html' ? page.getByRole('button',{name:'Back',exact:true})
      : file === 'events.html' ? page.getByRole('button',{name:/Back to Home$/})
      : page.getByRole('link',{name:file==='supply-coming-soon.html'?'Back to Custodial Home':'Back',exact:true});
    await back.click();
    await expect.poll(()=>new URL(page.url()).pathname).toBe(output+'/index.html');
  });
}

test('compiled Employee Events uses enrolled-phone transport and never the public Viewer feed', async ({ page }) => {
  await page.addInitScript(({ deviceId, credential, seal }) => {
    const principal={schema_version:'custodial-protected-principal.v1',device_id:deviceId,employee_id:'00000000-0000-4000-8000-000000000809',credential_id:'00000000-0000-4000-8000-000000000810',credential_operation_id:'00000000-0000-4000-8000-000000000811',assignment_epoch:1,installation_seal:seal,enrolled_at:'2026-08-01T00:00:00.000Z'};
    window.__testInstallNavigationVault({deviceId,credential,seal,principal});
    const installationRecord = JSON.stringify({
      schema_version: 1,
      credential,
      device_id: deviceId,
      installation_seal: seal,
      enrolled_at: '2026-08-01T00:00:00.000Z',
      migrated_from_credential_only_state: false,principal,
    });
    localStorage.setItem(
      'capacitor-storage_memphis_zoo_custodial_installation_record_v1',
      JSON.stringify(installationRecord),
    );
    for (const key of ['memphisAssignedDeviceId', 'mz_scan_device_id', 'mz_employee_hub_device_id']) {
      localStorage.setItem(key, deviceId);
    }
    localStorage.setItem('memphisZooCustodialInstallationSeal', seal);
  }, {
    deviceId: 'KIOSK_08',
    credential: 'native-events-protected-device-credential',
    seal: 'native-events-installation-seal',
  });

  const eventRequests = [];
  await page.route('https://memphis-zoo-mcp.onrender.com/**', async (route) => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (pathname.includes('events')) eventRequests.push({ pathname, headers: request.headers() });
    const data = pathname === '/device-auth/status'
      ? { authenticated: true, canonical_device_id: 'KIOSK_08', device_id: 'KIOSK_08', employee_name: 'Karen Robinson',employee_id:'00000000-0000-4000-8000-000000000809',credential_id:'00000000-0000-4000-8000-000000000810',assignment_epoch:1 }
      : (pathname === '/employee-events-api' ? [{
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          event_name: 'Zoo Lights',
          event_date: '2099-08-26',
          end_date: '2099-08-26',
          start_time: '13:30:00',
          end_time: '15:00:00',
          display_location: 'Nocturnal',
          status: 'SCHEDULED',
        }] : []);
    if(pathname==='/employee-events-api')return route.fulfill({contentType:'application/json',body:JSON.stringify({ok:true,feed:{schema:'custodial.events-feed.v1',timezone:'America/Chicago',source:'events_app_events',state:'snapshot',coverage:'published_records_only',mailbox_completeness_verified:false,generated_at:new Date().toISOString(),rows:[{id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',revision:1,timezone:'America/Chicago',name:'Zoo Lights',location:'Nocturnal',date:'2099-08-26',end_date:'2099-08-26',start_time:'13:30:00',end_time:'15:00:00',status:'SCHEDULED',attendees:100,requirements:[],custodial_notes:''}]},meta:{canonical_device_id:'KIOSK_08',employee_id:'00000000-0000-4000-8000-000000000809',credential_id:'00000000-0000-4000-8000-000000000810',assignment_epoch:1}})});
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, data }) });
  });

  await page.goto(`${output}/events.html?hub=employee`);
  await expect(page.locator('#events-content article[data-event-id] h3')).toHaveText('Zoo Lights');
  await expect(page.locator('#events-content article[data-event-id]')).toContainText('Nocturnal');
  await expect(page.locator('#events-content article[data-event-id]')).toContainText('1:30');
  await expect(page.getByRole('button', { name: 'Try Again', exact: true })).toHaveCount(0);
  expect(eventRequests).toHaveLength(1);
  expect(eventRequests[0].pathname).toBe('/employee-events-api');
  expect(eventRequests[0].headers['x-device-id']).toBe('KIOSK_08');
  expect(eventRequests[0].headers.authorization).toBe('Device native-events-protected-device-credential');
});

test('native NFC remains ambient on compatibility modules and accepts the same tag twice', async ({ page }) => {
  await page.addInitScript(({ deviceId, credential, seal }) => {
    const principal={schema_version:'custodial-protected-principal.v1',device_id:deviceId,employee_id:'00000000-0000-4000-8000-000000000809',credential_id:'00000000-0000-4000-8000-000000000810',credential_operation_id:'00000000-0000-4000-8000-000000000811',assignment_epoch:1,installation_seal:seal,enrolled_at:'2026-08-01T00:00:00.000Z'};
    window.__testInstallNavigationVault({deviceId,credential,seal,principal});
    const installationRecord = JSON.stringify({
      schema_version: 1,
      credential,
      device_id: deviceId,
      installation_seal: seal,
      enrolled_at: '2026-08-01T00:00:00.000Z',
      migrated_from_credential_only_state: false,principal,
    });
    localStorage.setItem(
      'capacitor-storage_memphis_zoo_custodial_installation_record_v1',
      JSON.stringify(installationRecord),
    );
    for (const key of ['memphisAssignedDeviceId', 'mz_scan_device_id', 'mz_employee_hub_device_id']) {
      localStorage.setItem(key, deviceId);
    }
    localStorage.setItem('memphisZooCustodialInstallationSeal', seal);
  }, {
    deviceId: 'KIOSK_08',
    credential: 'native-navigation-protected-device-credential',
    seal: 'native-navigation-installation-seal',
  });
  await page.route('https://memphis-zoo-mcp.onrender.com/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    const data = pathname === '/device-auth/status'
      ? { authenticated: true, canonical_device_id: 'KIOSK_08', device_id: 'KIOSK_08', employee_name: 'Karen Robinson',employee_id:'00000000-0000-4000-8000-000000000809',credential_id:'00000000-0000-4000-8000-000000000810',assignment_epoch:1 }
      : (pathname.includes('/my-day-summary') ? { service_date: '2026-08-02', groups: [] } : {});
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, data }),
    });
  });

  await page.goto(`${output}/events.html?hub=employee`);
  await expect.poll(() => page.evaluate(() => window.MemphisMobile?.securityStatus?.().state)).toBe('enrolled');
  await expect.poll(() => page.evaluate(() => typeof window.__dispatchCustodialNativeScanForTest)).toBe('function');

  const scan = 'memphiszoo://scan?code=RESTROOM_TRACE&token=secret&mz_nfc_handoff=11111111-1111-4111-8111-111111111111';
  await page.evaluate((url) => window.__dispatchCustodialNativeScanForTest(url), scan);
  await page.waitForURL((url) => url.pathname.endsWith('/scan.html') && url.searchParams.get('code') === 'RESTROOM_TRACE');
  let target = new URL(page.url());
  expect(target.searchParams.get('device')).toBe('KIOSK_08');
  expect(target.searchParams.get('source')).toBe('native-nfc');
  expect(target.searchParams.get('token')).toBeNull();
  expect(target.searchParams.get('mz_nfc_handoff')).toBeNull();

  await expect.poll(() => page.evaluate(() => typeof window.__dispatchCustodialNativeScanForTest)).toBe('function');
  await Promise.all([
    page.waitForNavigation(),
    page.evaluate((url) => window.__dispatchCustodialNativeScanForTest(url), scan),
  ]);
  target = new URL(page.url());
  expect(target.pathname).toContain('/scan.html');
  expect(target.searchParams.get('code')).toBe('RESTROOM_TRACE');
});

test('a stale launch handoff is not reclaimed after reaching its protected scan route', async ({ page }) => {
  const handoff = '22222222-2222-4222-8222-222222222222';
  await page.addInitScript(({ deviceId, credential, seal, launchUrl }) => {
    const principal={schema_version:'custodial-protected-principal.v1',device_id:deviceId,employee_id:'00000000-0000-4000-8000-000000000809',credential_id:'00000000-0000-4000-8000-000000000810',credential_operation_id:'00000000-0000-4000-8000-000000000811',assignment_epoch:1,installation_seal:seal,enrolled_at:'2026-08-01T00:00:00.000Z'};
    window.__testInstallNavigationVault({deviceId,credential,seal,principal});
    const installationRecord = JSON.stringify({
      schema_version: 1,
      credential,
      device_id: deviceId,
      installation_seal: seal,
      enrolled_at: '2026-08-01T00:00:00.000Z',
      migrated_from_credential_only_state: false,principal,
    });
    localStorage.setItem(
      'capacitor-storage_memphis_zoo_custodial_installation_record_v1',
      JSON.stringify(installationRecord),
    );
    for (const key of ['memphisAssignedDeviceId', 'mz_scan_device_id', 'mz_employee_hub_device_id']) {
      localStorage.setItem(key, deviceId);
    }
    localStorage.setItem('memphisZooCustodialInstallationSeal', seal);
    window.__MZ_CUSTODIAL_NATIVE_LAUNCH_URL_FOR_TEST__ = launchUrl;
  }, {
    deviceId: 'KIOSK_08',
    credential: 'native-navigation-protected-device-credential',
    seal: 'native-navigation-installation-seal',
    launchUrl: `memphiszoo://scan?code=NOCX&mz_nfc_handoff=${handoff}`,
  });
  await page.route('https://memphis-zoo-mcp.onrender.com/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    const data = pathname === '/device-auth/status'
      ? { authenticated: true, canonical_device_id: 'KIOSK_08', device_id: 'KIOSK_08', employee_name: 'Karen Robinson',employee_id:'00000000-0000-4000-8000-000000000809',credential_id:'00000000-0000-4000-8000-000000000810',assignment_epoch:1 }
      : (pathname.includes('/my-day-summary') ? { service_date: '2026-08-02', groups: [] } : {});
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, data }) });
  });

  await page.goto(`${output}/events.html?hub=employee`);
  await page.waitForURL((url) => url.pathname.endsWith('/scan.html')
    && url.searchParams.get('code') === 'NOCX'
    && url.searchParams.get('source') === 'native-nfc');
  await page.evaluate(() => window.MemphisNativeScanHandoffReady);

  expect(await page.evaluate(() => sessionStorage.getItem('mz_custodial_native_launch_calls_for_test'))).toBe('1');
  expect(new URL(page.url()).searchParams.get('device')).toBe('KIOSK_08');
});
