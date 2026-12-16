const fs = require('node:fs');
const path = require('node:path');
const {
  withAndroidColors,
  withAndroidStyles,
  withAppBuildGradle,
  withDangerousMod,
  withMainActivity,
} = require('@expo/config-plugins');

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

function withPhysicalButtonAzanStop(config) {
  return withMainActivity(config, (modConfig) => {
    let contents = modConfig.modResults.contents;

    if (!contents.includes('import android.view.KeyEvent')) {
      contents = contents.replace(
        'import android.os.Bundle',
        'import android.os.Bundle\nimport android.view.KeyEvent',
      );
    }

    if (!contents.includes('import com.m3muslim.prayeralarm.PrayerPlaybackService')) {
      contents = contents.replace(
        'import expo.modules.ReactActivityDelegateWrapper',
        'import com.m3muslim.prayeralarm.PrayerPlaybackService\n\nimport expo.modules.ReactActivityDelegateWrapper',
      );
    }

    if (!contents.includes('override fun dispatchKeyEvent(event: KeyEvent)')) {
      const marker = 'class MainActivity : ReactActivity() {';
      const methodBlock = [
        marker,
        '  override fun dispatchKeyEvent(event: KeyEvent): Boolean {',
        '    if (',
        '      event.action == KeyEvent.ACTION_DOWN &&',
        '      PrayerPlaybackService.isPlaying &&',
        '      isAzanStopKey(event.keyCode)',
        '    ) {',
        '      PrayerPlaybackService.stop(this)',
        '      return true',
        '    }',
        '    return super.dispatchKeyEvent(event)',
        '  }',
        '',
        '  private fun isAzanStopKey(keyCode: Int): Boolean =',
        '    keyCode == KeyEvent.KEYCODE_VOLUME_UP ||',
        '      keyCode == KeyEvent.KEYCODE_VOLUME_DOWN ||',
        '      keyCode == KeyEvent.KEYCODE_VOLUME_MUTE ||',
        '      keyCode == KeyEvent.KEYCODE_POWER ||',
        '      keyCode == KeyEvent.KEYCODE_HEADSETHOOK ||',
        '      keyCode == KeyEvent.KEYCODE_MEDIA_STOP ||',
        '      keyCode == KeyEvent.KEYCODE_MEDIA_PAUSE ||',
        '      keyCode == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE',
      ].join('\n');

      if (!contents.includes(marker)) {
        throw new Error('Could not find MainActivity declaration in MainActivity.kt.');
      }
      contents = contents.replace(marker, methodBlock);
    }

    modConfig.modResults.contents = contents;
    return modConfig;
  });
}

function withEmeraldSplash(config) {
  config = withAndroidColors(config, (modConfig) => {
    const colors = modConfig.modResults.resources.color ?? [];
    const existing = colors.find((item) => item.$?.name === 'splashscreen_background');
    if (existing) {
      existing._ = '#0C1510';
    } else {
      colors.push({ $: { name: 'splashscreen_background' }, _: '#0C1510' });
    }
    modConfig.modResults.resources.color = colors;
    return modConfig;
  });

  config = withAndroidStyles(config, (modConfig) => {
    const styles = modConfig.modResults.resources.style ?? [];
    const splashStyle = styles.find((item) => item.$?.name === 'Theme.App.SplashScreen');
    if (splashStyle) {
      splashStyle.item = splashStyle.item ?? [];
      const bgItem = splashStyle.item.find((item) => item.$?.name === 'android:windowBackground');
      if (bgItem) {
        bgItem._ = '@drawable/splash_background';
      } else {
        splashStyle.item.push({ $: { name: 'android:windowBackground' }, _: '@drawable/splash_background' });
      }
    }
    modConfig.modResults.resources.style = styles;
    return modConfig;
  });

  return config;
}

module.exports = function withPrayerAlarm(config) {
  config = withWindowsShortCmakePaths(config);
  config = withPhysicalButtonAzanStop(config);
  config = withEmeraldSplash(config);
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

      const duaAfterAzanSource = path.join(
        modConfig.modRequest.projectRoot,
        'src',
        'quran',
        'data',
        'dua-audio',
        'OD-025.mp3',
      );
      if (fs.existsSync(duaAfterAzanSource)) {
        fs.copyFileSync(duaAfterAzanSource, path.join(rawDirectory, 'dua_after_azan.mp3'));
      }

      const drawableDirectory = path.join(
        modConfig.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'res',
        'drawable',
      );
      fs.mkdirSync(drawableDirectory, { recursive: true });
      fs.writeFileSync(
        path.join(drawableDirectory, 'splash_background.xml'),
        [
          '<?xml version="1.0" encoding="utf-8"?>',
          '<layer-list xmlns:android="http://schemas.android.com/apk/res/android">',
          '  <item>',
          '    <color android:color="@color/splashscreen_background" />',
          '  </item>',
          '  <item',
          '    android:width="84dp"',
          '    android:height="84dp"',
          '    android:drawable="@drawable/ic_notification_app"',
          '    android:gravity="center" />',
          '</layer-list>',
          '',
        ].join('\n'),
      );

      return modConfig;
    },
  ]);
};
