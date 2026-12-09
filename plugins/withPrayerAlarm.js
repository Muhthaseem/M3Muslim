const fs = require('node:fs');
const path = require('node:path');
const { withAppBuildGradle, withDangerousMod } = require('@expo/config-plugins');

const audioFiles = [
  ['Azan by Abdullah Al-Zaili Mosque Al-Furqan Jeddah(MP3_320K).mp3', 'azan_classic.mp3'],
  ['Beautiful Azan _ Sheikh Shaya Al-Tamimi _ Soothing Voice _ Light Upon Light(MP3_320K).mp3', 'azan_makkah.mp3'],
  ['FAJR AZAN (The Call To Prayer) _ Mishary Rashid Alafasy(MP3_320K).mp3', 'azan_fajr_special.mp3'],
  ['Mohamed Tarek - Best Azan _ الأذان بصوت خاشع(MP3_320K).mp3', 'azan_madinah.mp3'],
  ['The Adhan - Omar Hisham Al Arabi _ الأذان بصوت عمر هشام العربي _ The Call to Prayer(MP3_320K).mp3', 'azan_omar_hisham.mp3'],
];

function withWindowsShortCmakePaths(config) {
  return withAppBuildGradle(config, (modConfig) => {
    const contents = modConfig.modResults.contents;
    const marker = '-DCMAKE_OBJECT_PATH_MAX=240';
    if (contents.includes(`arguments "${marker}"`)) {
      return modConfig;
    }

    const defaultConfig = contents.match(/(\n[ \t]*defaultConfig[ \t]*\{)([\s\S]*?)(\n[ \t]*\})/);
    if (!defaultConfig) {
      throw new Error('Could not find defaultConfig in android/app/build.gradle.');
    }

    const closingIndent = defaultConfig[3].match(/\n([ \t]*)\}/)[1];
    const indent = `${closingIndent}    `;
    const nestedIndent = `${indent}    `;
    const windowsCmakeSetting = [
      `${indent}if (System.getProperty("os.name").toLowerCase().contains("windows")) {`,
      `${nestedIndent}externalNativeBuild {`,
      `${nestedIndent}    cmake {`,
      `${nestedIndent}        arguments "${marker}"`,
      `${nestedIndent}    }`,
      `${nestedIndent}}`,
      `${indent}}`,
    ].join('\n');

    modConfig.modResults.contents = contents.replace(
      defaultConfig[0],
      `${defaultConfig[1]}${defaultConfig[2]}\n${windowsCmakeSetting}${defaultConfig[3]}`,
    );
    return modConfig;
  });
}

module.exports = function withPrayerAlarm(config) {
  config = withWindowsShortCmakePaths(config);
  return withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const sourceDirectory = path.join(modConfig.modRequest.projectRoot, 'assets', 'azan_proper');
      const rawDirectory = path.join(modConfig.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res', 'raw');
      fs.mkdirSync(rawDirectory, { recursive: true });

      for (const [sourceName, targetName] of audioFiles) {
        const source = path.join(sourceDirectory, sourceName);
        if (!fs.existsSync(source)) {
          throw new Error(`Required Azan audio asset is missing: ${sourceName}`);
        }
        fs.copyFileSync(source, path.join(rawDirectory, targetName));
      }

      return modConfig;
    },
  ]);
};
