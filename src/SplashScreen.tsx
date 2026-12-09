import { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Image,
  StyleSheet,
  Text,
  View,
} from 'react-native';

type SplashScreenProps = {
  ready: boolean;
  version: string;
  onFinish: () => void;
};

const MIN_SPLASH_MS = 2100;

export function SplashScreen({ ready, version, onFinish }: SplashScreenProps) {
  const overlayOpacity = useRef(new Animated.Value(1)).current;
  const overlayScale = useRef(new Animated.Value(1)).current;
  const logoScale = useRef(new Animated.Value(0.72)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const titleOpacity = useRef(new Animated.Value(0)).current;
  const titleOffset = useRef(new Animated.Value(18)).current;
  const shimmerProgress = useRef(new Animated.Value(0)).current;
  const footerOpacity = useRef(new Animated.Value(0)).current;
  const footerOffset = useRef(new Animated.Value(14)).current;
  const ringOneProgress = useRef(new Animated.Value(0)).current;
  const ringTwoProgress = useRef(new Animated.Value(0)).current;
  const minDelayElapsed = useRef(false);
  const readyRef = useRef(ready);
  const dismissed = useRef(false);
  const onFinishRef = useRef(onFinish);

  readyRef.current = ready;
  onFinishRef.current = onFinish;

  useEffect(() => {
    const entrance = Animated.sequence([
      Animated.parallel([
        Animated.spring(logoScale, {
          toValue: 1,
          speed: 11,
          bounciness: 8,
          useNativeDriver: true,
        }),
        Animated.timing(logoOpacity, {
          toValue: 1,
          duration: 420,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
      Animated.parallel([
        Animated.timing(titleOpacity, {
          toValue: 1,
          duration: 380,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(titleOffset, {
          toValue: 0,
          duration: 380,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(shimmerProgress, {
          toValue: 1,
          duration: 620,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
      Animated.parallel([
        Animated.timing(footerOpacity, {
          toValue: 1,
          duration: 360,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(footerOffset, {
          toValue: 0,
          duration: 360,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
    ]);

    const ringLoop = (progress: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(progress, {
            toValue: 1,
            duration: 2200,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(progress, {
            toValue: 0,
            duration: 0,
            useNativeDriver: true,
          }),
        ]),
      );

    const pulseOne = ringLoop(ringOneProgress, 0);
    const pulseTwo = ringLoop(ringTwoProgress, 1100);

    entrance.start();
    pulseOne.start();
    pulseTwo.start();

    const timer = setTimeout(() => {
      minDelayElapsed.current = true;
      if (readyRef.current) {
        dismissSplash();
      }
    }, MIN_SPLASH_MS);

    return () => {
      clearTimeout(timer);
      entrance.stop();
      pulseOne.stop();
      pulseTwo.stop();
    };
  }, []);

  useEffect(() => {
    if (ready && minDelayElapsed.current) {
      dismissSplash();
    }
  }, [ready]);

  function dismissSplash() {
    if (dismissed.current) return;
    dismissed.current = true;
    Animated.parallel([
      Animated.timing(overlayOpacity, {
        toValue: 0,
        duration: 380,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(overlayScale, {
        toValue: 1.04,
        duration: 380,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        onFinishRef.current();
      } else {
        onFinishRef.current();
      }
    });
  }

  const ringStyle = (progress: Animated.Value, borderColor: string) => ({
    borderColor,
    opacity: progress.interpolate({
      inputRange: [0, 0.2, 1],
      outputRange: [0, 0.5, 0],
    }),
    transform: [
      {
        scale: progress.interpolate({
          inputRange: [0, 1],
          outputRange: [0.95, 2.05],
        }),
      },
    ],
  });

  const shimmerScaleX = shimmerProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0.05, 1],
  });

  return (
    <Animated.View
      pointerEvents="auto"
      accessibilityLabel="M3 Muslim loading screen"
      style={[
        styles.overlay,
        {
          opacity: overlayOpacity,
          transform: [{ scale: overlayScale }],
        },
      ]}
    >
      <View style={styles.ambientTopGlow} />
      <View style={styles.ambientBottomGlow} />

      <View style={styles.centerBlock}>
        <View style={styles.emblemStage}>
          <Animated.View style={[styles.pulseRing, ringStyle(ringOneProgress, '#42C58A')]} />
          <Animated.View style={[styles.pulseRing, ringStyle(ringTwoProgress, '#E8AE42')]} />
          <Animated.View
            style={[
              styles.logoFrame,
              {
                opacity: logoOpacity,
                transform: [{ scale: logoScale }],
              },
            ]}
          >
            <Image
              source={require('../assets/m3-muslim-app-icon.png')}
              style={styles.logoImage}
              accessible={false}
            />
          </Animated.View>
        </View>

        <Animated.View
          style={[
            styles.titleBlock,
            {
              opacity: titleOpacity,
              transform: [{ translateY: titleOffset }],
            },
          ]}
        >
          <Text style={styles.appName}>M3 Muslim</Text>
          <Text style={styles.tagline}>PRAYER · QURAN · QIBLA</Text>
          <View style={styles.accentTrack}>
            <Animated.View
              style={[
                styles.accentBar,
                { transform: [{ scaleX: shimmerScaleX }] },
              ]}
            />
          </View>
        </Animated.View>
      </View>

      <Animated.View
        style={[
          styles.footer,
          {
            opacity: footerOpacity,
            transform: [{ translateY: footerOffset }],
          },
        ]}
      >
        <Text style={styles.developerEyebrow}>DEVELOPED BY</Text>
        <Text style={styles.developerName}>Muhthaseem</Text>
        <Text style={styles.versionText}>Version {version}</Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#0C1510',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 28,
    paddingTop: 72,
    paddingBottom: 42,
    zIndex: 999,
    elevation: 24,
  },
  ambientTopGlow: {
    position: 'absolute',
    top: -120,
    width: 340,
    height: 340,
    borderRadius: 170,
    backgroundColor: '#195134',
    opacity: 0.24,
  },
  ambientBottomGlow: {
    position: 'absolute',
    bottom: -140,
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: '#246D4C',
    opacity: 0.14,
  },
  centerBlock: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 28,
  },
  emblemStage: {
    width: 200,
    height: 200,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulseRing: {
    position: 'absolute',
    width: 112,
    height: 112,
    borderRadius: 56,
    borderWidth: 2,
  },
  logoFrame: {
    width: 112,
    height: 112,
    borderRadius: 32,
    backgroundColor: '#195134',
    borderWidth: 2,
    borderColor: '#42C58A',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.35,
    shadowRadius: 18,
    elevation: 10,
  },
  logoImage: {
    width: 112,
    height: 112,
  },
  titleBlock: {
    alignItems: 'center',
    gap: 8,
  },
  appName: {
    color: '#F4F5F4',
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  tagline: {
    color: '#9FB1A6',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 2.2,
  },
  accentTrack: {
    width: 112,
    height: 3,
    borderRadius: 2,
    backgroundColor: '#1E3127',
    overflow: 'hidden',
    marginTop: 8,
  },
  accentBar: {
    width: '100%',
    height: '100%',
    borderRadius: 2,
    backgroundColor: '#42C58A',
  },
  footer: {
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderRadius: 18,
    backgroundColor: '#132019',
    borderWidth: 1,
    borderColor: '#253C2F',
    minWidth: 210,
  },
  developerEyebrow: {
    color: '#42C58A',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.8,
  },
  developerName: {
    color: '#F4F5F4',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  versionText: {
    color: '#88998F',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
});
