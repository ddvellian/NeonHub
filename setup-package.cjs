const fs = require('fs');
const path = require('path');

const pkgPath = path.join(__dirname, 'package.json');
if (!fs.existsSync(pkgPath)) {
  console.error('Ошибка: файл package.json не найден в текущей папке.');
  process.exit(1);
}

const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));

pkg.name = 'neonhub';
pkg.version = '1.0.0';
pkg.description = 'NeonHub — личный хаб подписок, бюджета, целей и привычек';
pkg.main = 'electron/main.cjs';

pkg.scripts = {
  dev: 'vite',
  build: 'vite build',
  preview: 'vite preview',
  'electron:dev': 'npm run build && electron .',
  'android:sync': 'npm run build && npx cap sync android'
};

pkg.build = {
  appId: 'com.neonhub.app',
  productName: 'NeonHub',
  directories: {
    output: 'release'
  },
  files: [
    'dist/**/*',
    'electron/**/*'
  ],
  win: {
    target: [
      {
        target: 'nsis',
        arch: ['x64']
      }
    ]
  },
  nsis: {
    oneClick: false,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true
  },
  publish: [
    {
      provider: 'github',
      owner: 'ddvellian',
      repo: 'neonhub',
      releaseType: 'release'
    }
  ]
};

fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
console.log('✅ package.json успешно обновлен (все установленные версии пакетов сохранены).');
