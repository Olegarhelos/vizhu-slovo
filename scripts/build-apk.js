// Сборка APK для Android. Запуск: npm run apk
// Готовый файл кладётся в папку dist/.
//
// Где искать Java и Android SDK: переменные JAVA_HOME и ANDROID_HOME,
// а если их нет — папка Android в профиле пользователя (так их установили для этого проекта).
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const toolsDir = path.join(os.homedir(), 'Android');
const javaHome = process.env.JAVA_HOME && fs.existsSync(path.join(process.env.JAVA_HOME, 'bin')) && !/1\.8|jre/i.test(process.env.JAVA_HOME)
  ? process.env.JAVA_HOME
  : path.join(toolsDir, 'jdk-21');
const sdk = process.env.ANDROID_HOME || path.join(toolsDir, 'sdk');

for (const [name, dir] of [['Java 21', javaHome], ['Android SDK', sdk]]) {
  if (!fs.existsSync(dir)) {
    console.error(`Не найден ${name}: ${dir}`);
    process.exit(1);
  }
}

// Gradle узнаёт путь к Android SDK из файла local.properties.
fs.writeFileSync(path.join(root, 'android', 'local.properties'), `sdk.dir=${sdk.replace(/\\/g, '\\\\').replace(/:/g, '\\:')}\n`);

const version = require(path.join(root, 'package.json')).version;
const isWin = process.platform === 'win32';
const androidDir = path.join(root, 'android');
// Полный путь: на некоторых Windows командная строка не ищет программы в текущей папке.
const gradle = `"${path.join(androidDir, isWin ? 'gradlew.bat' : 'gradlew')}"`;
console.log(`Сборка «Вижу слово» ${version}…`);
const result = spawnSync(gradle, ['assembleDebug', '--console=plain'], {
  cwd: androidDir,
  stdio: 'inherit',
  shell: isWin,
  env: { ...process.env, JAVA_HOME: javaHome, ANDROID_HOME: sdk },
});
if (result.status !== 0) {
  console.error('Сборка не удалась');
  process.exit(result.status || 1);
}

const built = path.join(root, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
const outDir = path.join(root, 'dist');
fs.mkdirSync(outDir, { recursive: true });
const target = path.join(outDir, `vizhu-slovo-${version}.apk`);
fs.copyFileSync(built, target);
console.log(`Готово: ${target} (${(fs.statSync(target).size / 1048576).toFixed(1)} МБ)`);
