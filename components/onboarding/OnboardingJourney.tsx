import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
  type ViewStyle,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Avatar } from '@/components/ui';
import { PremiumBackdrop } from '@/components/PremiumBackdrop';
import { PillGlide } from '@/components/motionPrimitives';
import { Colors, Fonts, Radii } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { ORBIT_LAYER_RING } from '@/lib/orbitVisual';
import { hapticLight, hapticSuccess, hapticWarning } from '@/lib/feedback';

type Chapter = 'reveal' | 'known' | 'circle' | 'pulse' | 'discover' | 'intros' | 'finish';
const CHAPTERS: Chapter[] = ['known', 'circle', 'pulse', 'discover', 'intros'];
const CHAPTER_NAME: Record<Chapter, string> = {
  reveal: '',
  known: 'Known',
  circle: 'Circle',
  pulse: 'Pulse',
  discover: 'Discover',
  intros: 'Intros',
  finish: 'Ready',
};

const GREY = ORBIT_LAYER_RING.known;
const GREEN = ORBIT_LAYER_RING.circle;
const CYAN = Colors.cyan;

const REVEAL_SCALE = 1.3;
const SEAT = 40;
const SMALL = 28;
const CENTER = 62;

const portrait = (kind: 'men' | 'women', n: number) =>
  `https://randomuser.me/api/portraits/${kind}/${n}.jpg`;
const FACES = {
  maya: portrait('women', 44),
  jordan: portrait('men', 32),
  alex: portrait('men', 75),
  sam: portrait('women', 68),
};

const CHAPTER_COLOR: Record<Chapter, string> = {
  reveal: Colors.accent,
  known: '#A39E96',
  circle: GREEN,
  pulse: CYAN,
  discover: Colors.accent,
  intros: Colors.accent,
  finish: Colors.accent,
};

/** Same icons as the app's tabs and connect screens. */
const CHAPTER_ICON: Record<Chapter, keyof typeof Ionicons.glyphMap> = {
  reveal: 'planet',
  known: 'person-add',
  circle: 'planet',
  pulse: 'pulse-outline',
  discover: 'compass',
  intros: 'git-network',
  finish: 'sparkles',
};

const useAV = (v: number) => useState(() => new Animated.Value(v))[0];

/**
 * First-run journey: profile reveal → interactive orbit chapters → real orbit.
 * Everything here is demo state; nothing touches the user's real network.
 */
export function OnboardingJourney({ mode }: { mode: 'first' | 'replay' }) {
  const insets = useSafeAreaInsets();
  const { width: W, height: H } = useWindowDimensions();
  const { profile, completeLayersIntro } = useApp();

  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled()
      .then(setReduce)
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => sub.remove();
  }, []);
  const d = useCallback((ms: number) => (reduce ? 1 : ms), [reduce]);

  // Geometry
  const sheetH = Math.round(Math.min(H * 0.43, 400));
  const stageTop = insets.top + 52;
  const stageH = H - sheetH - stageTop;
  const cx = W / 2;
  const cy = stageTop + stageH / 2;
  const R = Math.max(70, Math.min(W * 0.3, (stageH / 2 - 30) / 1.62, 120));
  const revealOffset = H * 0.44 - cy;

  const at = (deg: number, r: number) => {
    const a = (deg * Math.PI) / 180;
    return { x: Math.cos(a) * r, y: Math.sin(a) * r };
  };
  const seats = useMemo(() => [-90, -30, 30, 90, 150, 210].map((deg) => at(deg, R)), [R]);
  const pulsePos = useMemo(() => at(120, R * 1.5), [R]);
  const second = useMemo(
    () => [
      { ...at(-112, R * 1.62), parent: 0, name: 'Sam' },
      { ...at(-70, R * 1.62), parent: 0, name: '' },
      { ...at(-48, R * 1.62), parent: 1, name: '' },
      { ...at(-10, R * 1.62), parent: 1, name: '' },
    ],
    [R]
  );

  // Animated values
  const photoScale = useAV(2.1);
  const photoOp = useAV(0);
  const orbitShift = useAV(revealOffset);
  const orbitScale = useAV(REVEAL_SCALE);
  const ringOp = useAV(0);
  const seatIn = [useAV(0), useAV(0), useAV(0), useAV(0), useAV(0), useAV(0)];
  const revealText = useAV(0);
  const sheetIn = useAV(0);
  const flip = useAV(0);
  const progFill = useAV(0);
  const maya = useAV(0);
  const mayaGreen = useAV(0);
  const jordan = useAV(0);
  const jordanLine = useAV(0);
  const alex = useAV(0);
  const secondIn = [useAV(0), useAV(0), useAV(0), useAV(0)];
  const glow = useAV(0);
  const [dot] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }));
  const dotOp = useAV(0);
  const exit = useAV(1);
  const scan = useAV(0);
  const focus = useAV(0);
  const hintBob = useAV(0);
  const [moreBelow, setMoreBelow] = useState(false);
  const scrollBox = useRef({ layout: 0, content: 0, y: 0 });
  const measureMore = () => {
    const { layout, content, y } = scrollBox.current;
    setMoreBelow(layout > 0 && content - layout - y > 12);
  };

  const [chapter, setChapter] = useState<Chapter>('reveal');
  const [revealReady, setRevealReady] = useState(false);
  const [glowAt, setGlowAt] = useState<{
    x: number;
    y: number;
    size: number;
  } | null>(null);
  const [burst, setBurst] = useState<{
    x: number;
    y: number;
    key: number;
    color: string;
  } | null>(null);

  const [knownStep, setKnownStep] = useState<0 | 1 | 2>(0);
  const [circleStep, setCircleStep] = useState<0 | 1 | 2>(0);
  const [pulseLinked, setPulseLinked] = useState(false);
  const [pulseOk, setPulseOk] = useState(false);
  const [pulseBlocked, setPulseBlocked] = useState(false);
  const [discoverShown, setDiscoverShown] = useState(false);
  const [introTab, setIntroTab] = useState<'received' | 'sent' | 'pulse'>('received');

  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, reduce ? 0 : ms));
  };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const pop = (x: number, y: number, color: string) => {
    setBurst({ x, y, key: Date.now(), color });
  };

  /** Dim the sheet while the orbit plays a beat, so the eye goes up to the Circle. */
  const spotlight = (holdMs: number) => {
    if (reduce) return;
    focus.stopAnimation();
    Animated.sequence([
      Animated.timing(focus, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.delay(holdMs),
      Animated.timing(focus, {
        toValue: 0,
        duration: 320,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start();
  };

  useEffect(() => {
    if (!moreBelow || reduce) {
      hintBob.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(hintBob, {
          toValue: 1,
          duration: 700,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(hintBob, {
          toValue: 0,
          duration: 700,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [moreBelow, reduce, hintBob]);

  // Glow loop
  useEffect(() => {
    if (!glowAt || reduce) {
      glow.setValue(glowAt ? 1 : 0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(glow, {
          toValue: 1,
          duration: 900,
          useNativeDriver: true,
        }),
        Animated.timing(glow, {
          toValue: 0,
          duration: 900,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [glowAt, reduce, glow]);

  // Part 1 — profile reveal
  useEffect(() => {
    const seq = Animated.sequence([
      Animated.timing(photoOp, {
        toValue: 1,
        duration: d(520),
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.delay(d(750)),
      Animated.parallel([
        Animated.timing(photoScale, {
          toValue: 1,
          duration: d(1000),
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(ringOp, {
          toValue: 1,
          duration: d(900),
          delay: d(250),
          useNativeDriver: true,
        }),
        Animated.stagger(
          d(90),
          seatIn.map((v) =>
            Animated.spring(v, {
              toValue: 1,
              friction: 7,
              tension: 70,
              delay: d(450),
              useNativeDriver: false,
            })
          )
        ),
      ]),
      Animated.timing(revealText, {
        toValue: 1,
        duration: d(520),
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);
    seq.start(({ finished }) => {
      if (finished) setRevealReady(true);
    });
    return () => seq.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const glowFor = (next: Chapter) => {
    if (next === 'known') setGlowAt({ ...seats[0], size: SEAT + 18 });
    else if (next === 'circle') setGlowAt({ ...seats[1], size: SEAT + 18 });
    else if (next === 'finish') setGlowAt({ ...seats[0], size: SEAT + 18 });
    else setGlowAt(null);
  };

  const switching = useRef(false);
  const sheetScroll = useRef<ScrollViewInstance>(null);

  const goChapter = (next: Chapter) => {
    if (switching.current) return;
    switching.current = true;
    hapticLight();
    glowFor(next);
    Animated.timing(flip, {
      toValue: -1,
      duration: d(200),
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      switching.current = false;
      sheetScroll.current?.scrollTo({ y: 0, animated: false });
      scrollBox.current.y = 0;
      setChapter(next);
      flip.setValue(1);
      progFill.setValue(0);
      Animated.spring(flip, {
        toValue: 0,
        friction: 9,
        tension: 70,
        useNativeDriver: true,
      }).start();
      Animated.timing(progFill, {
        toValue: 1,
        duration: d(520),
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    });
  };

  const explore = () => {
    if (chapter !== 'reveal') return;
    hapticLight();
    glowFor('known');
    setChapter('known');
    progFill.setValue(0);
    Animated.timing(progFill, {
      toValue: 1,
      duration: d(520),
      delay: d(380),
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
    // Separate starts: one interrupted animation must not cancel the others.
    Animated.timing(revealText, {
      toValue: 0,
      duration: d(220),
      useNativeDriver: true,
    }).start();
    Animated.timing(orbitShift, {
      toValue: 0,
      duration: d(760),
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: true,
    }).start();
    Animated.timing(orbitScale, {
      toValue: 1,
      duration: d(760),
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: true,
    }).start();
    Animated.spring(sheetIn, {
      toValue: 1,
      friction: 9,
      tension: 60,
      delay: d(220),
      useNativeDriver: true,
    }).start();
  };

  // Chapter entry effects
  useEffect(() => {
    if (chapter === 'discover') {
      Animated.stagger(
        d(120),
        secondIn.map((v) =>
          Animated.spring(v, {
            toValue: 1,
            friction: 7,
            tension: 70,
            useNativeDriver: true,
          })
        )
      ).start();
      hapticLight();
    } else if (chapter === 'intros') {
      const s0 = seats[0];
      const t = second[0];
      const run = Animated.loop(
        Animated.sequence([
          Animated.parallel([
            Animated.timing(dot, {
              toValue: { x: 0, y: 0 },
              duration: 1,
              useNativeDriver: true,
            }),
            Animated.timing(dotOp, {
              toValue: 1,
              duration: d(200),
              useNativeDriver: true,
            }),
          ]),
          Animated.timing(dot, {
            toValue: { x: s0.x, y: s0.y },
            duration: d(650),
            easing: Easing.inOut(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(dot, {
            toValue: { x: t.x, y: t.y },
            duration: d(650),
            easing: Easing.inOut(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(dotOp, {
            toValue: 0,
            duration: d(260),
            useNativeDriver: true,
          }),
          Animated.delay(d(500)),
        ])
      );
      if (!reduce) run.start();
      return () => {
        run.stop();
        dotOp.setValue(0);
      };
    } else if (chapter === 'finish') {
      const fade = (v: Animated.Value, native: boolean) =>
        Animated.timing(v, {
          toValue: 0,
          duration: d(600),
          useNativeDriver: native,
        });
      Animated.parallel([
        fade(maya, false),
        fade(jordan, false),
        fade(jordanLine, false),
        fade(alex, false),
        ...secondIn.map((v) => fade(v, true)),
      ]).start();
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapter]);

  // After a step lands, reveal its result if it fell below the fold. Chapter entry stays at top.
  useEffect(() => {
    if (!knownStep && !circleStep && !pulseOk && !pulseBlocked && !discoverShown) return;
    const t = setTimeout(() => sheetScroll.current?.scrollToEnd({ animated: !reduce }), 80);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [knownStep, circleStep, pulseOk, pulseBlocked, discoverShown]);

  // Interactions
  const addToKnown = () => {
    if (knownStep) return;
    hapticLight();
    spotlight(2000);
    setKnownStep(1);
    setGlowAt(null);
    Animated.spring(maya, {
      toValue: 1,
      friction: 6,
      tension: 80,
      useNativeDriver: false,
    }).start();
    pop(seats[0].x, seats[0].y, GREY);
    later(() => {
      Animated.timing(mayaGreen, {
        toValue: 1,
        duration: d(900),
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: false,
      }).start();
      setKnownStep(2);
      hapticSuccess();
      pop(seats[0].x, seats[0].y, GREEN);
    }, 1400);
  };

  const simulateScan = () => {
    if (circleStep) return;
    hapticLight();
    spotlight(1500);
    setCircleStep(1);
    scan.setValue(0);
    Animated.timing(scan, {
      toValue: 1,
      duration: d(900),
      easing: Easing.inOut(Easing.quad),
      useNativeDriver: true,
    }).start(() => {
      setGlowAt(null);
      Animated.parallel([
        Animated.spring(jordan, {
          toValue: 1,
          friction: 6,
          tension: 80,
          useNativeDriver: false,
        }),
        Animated.timing(jordanLine, {
          toValue: 1,
          duration: d(700),
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false,
        }),
      ]).start();
      setCircleStep(2);
      hapticSuccess();
      pop(seats[1].x, seats[1].y, GREEN);
    });
  };

  const generateLink = () => {
    if (pulseLinked) return;
    hapticLight();
    spotlight(800);
    setPulseLinked(true);
    Animated.spring(alex, {
      toValue: 1,
      friction: 6,
      tension: 80,
      useNativeDriver: false,
    }).start();
    pop(pulsePos.x, pulsePos.y, CYAN);
  };

  const sendOk = () => {
    if (pulseOk) return;
    hapticSuccess();
    setPulseOk(true);
  };
  const sendBlocked = () => {
    if (pulseBlocked) return;
    hapticWarning();
    setPulseBlocked(true);
  };

  const showReach = () => {
    if (discoverShown) return;
    hapticLight();
    spotlight(1500);
    setDiscoverShown(true);
    const s0 = seats[0];
    const t = second[0];
    dot.setValue({ x: 0, y: 0 });
    Animated.sequence([
      Animated.timing(dotOp, { toValue: 1, duration: d(160), useNativeDriver: true }),
      Animated.timing(dot, {
        toValue: { x: s0.x, y: s0.y },
        duration: d(600),
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(dot, {
        toValue: { x: t.x, y: t.y },
        duration: d(600),
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(dotOp, { toValue: 0, duration: d(240), useNativeDriver: true }),
    ]).start(() => {
      hapticSuccess();
      pop(t.x, t.y, Colors.accent);
      setGlowAt({ x: t.x, y: t.y, size: SMALL + 16 });
    });
  };

  const done = useRef(false);
  const complete = async () => {
    if (done.current) return;
    done.current = true;
    hapticSuccess();
    if (mode === 'first') {
      try {
        await completeLayersIntro();
      } catch {
        /* still continue into the app */
      }
    }
    Animated.timing(exit, {
      toValue: 0,
      duration: d(420),
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      if (mode === 'first') router.replace('/(tabs)');
      else if (router.canGoBack()) router.back();
      else router.replace('/(tabs)');
    });
  };

  const chapterIndex = CHAPTERS.indexOf(chapter);
  const canContinue =
    chapter === 'known'
      ? knownStep === 2
      : chapter === 'circle'
        ? circleStep === 2
        : chapter === 'pulse'
          ? pulseOk && pulseBlocked
          : chapter === 'discover'
            ? discoverShown
            : true;

  const next = () => {
    const i = CHAPTERS.indexOf(chapter);
    if (i >= 0 && i < CHAPTERS.length - 1) goChapter(CHAPTERS[i + 1]);
    else goChapter('finish');
  };

  const firstName = profile.name?.trim().split(/\s+/)[0] || '';
  const mayaRing = mayaGreen.interpolate({
    inputRange: [0, 1],
    outputRange: [GREY, GREEN],
  });

  return (
    <Animated.View style={[styles.screen, { opacity: exit }]}>
      <PremiumBackdrop />

      {/* Orbit stage */}
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            transform: [
              { translateY: orbitShift },
              { translateY: cy - H / 2 },
              { scale: orbitScale },
              { translateY: H / 2 - cy },
            ],
          },
        ]}
      >
        <Animated.View
          style={[
            styles.ring,
            {
              left: cx - R,
              top: cy - R,
              width: R * 2,
              height: R * 2,
              borderRadius: R,
              opacity: ringOp.interpolate({
                inputRange: [0, 1],
                outputRange: [0, 0.55],
              }),
            },
          ]}
        />
        <Animated.View
          style={[
            styles.ring,
            styles.ringOuter,
            {
              left: cx - R * 1.62,
              top: cy - R * 1.62,
              width: R * 3.24,
              height: R * 3.24,
              borderRadius: R * 1.62,
              opacity: secondIn[0].interpolate({
                inputRange: [0, 1],
                outputRange: [0, 0.4],
              }),
            },
          ]}
        />

        {/* Spokes */}
        {seats.map((p, i) => (
          <Spoke
            key={`s${i}`}
            cx={cx}
            cy={cy}
            from={{ x: 0, y: 0 }}
            to={p}
            progress={seatIn[i]}
            color="rgba(214,180,119,0.16)"
          />
        ))}
        <Spoke
          cx={cx}
          cy={cy}
          from={{ x: 0, y: 0 }}
          to={seats[0]}
          progress={maya}
          color={mayaRing}
          thick
        />
        <Spoke
          cx={cx}
          cy={cy}
          from={{ x: 0, y: 0 }}
          to={seats[1]}
          progress={jordanLine}
          color={GREEN}
          thick
        />
        {second.map((s, i) => (
          <Spoke
            key={`l${i}`}
            cx={cx}
            cy={cy}
            from={seats[s.parent]}
            to={s}
            progress={secondIn[i]}
            color="rgba(214,180,119,0.35)"
          />
        ))}

        {/* Empty seats */}
        {seats.map((p, i) => {
          const hide = i === 0 ? maya : i === 1 ? jordan : null;
          return (
            <Animated.View
              key={`e${i}`}
              style={[
                styles.node,
                {
                  left: cx + p.x - SEAT / 2,
                  top: cy + p.y - SEAT / 2,
                  width: SEAT,
                  height: SEAT,
                  borderRadius: SEAT / 2,
                  opacity: hide
                    ? Animated.multiply(
                        seatIn[i],
                        hide.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0.55, 0],
                        })
                      )
                    : Animated.multiply(seatIn[i], 0.55),
                  transform: [
                    {
                      scale: seatIn[i].interpolate({
                        inputRange: [0, 1],
                        outputRange: [0.3, 1],
                      }),
                    },
                  ],
                },
                styles.emptySeat,
              ]}
            >
              <Text style={styles.plus}>+</Text>
            </Animated.View>
          );
        })}

        {/* Demo people */}
        <DemoNode
          x={cx + seats[0].x}
          y={cy + seats[0].y}
          size={SEAT}
          appear={maya}
          initials="MC"
          photo={FACES.maya}
          name="Maya"
          labelAbove
          ring={mayaRing}
          dashedFade={mayaGreen}
        />
        <DemoNode
          x={cx + seats[1].x}
          y={cy + seats[1].y}
          size={SEAT}
          appear={jordan}
          initials="JR"
          photo={FACES.jordan}
          name="Jordan"
          ring={GREEN}
        />
        <DemoNode
          x={cx + pulsePos.x}
          y={cy + pulsePos.y}
          size={SEAT}
          appear={alex}
          initials="AK"
          photo={FACES.alex}
          name="Alex · Pulse"
          ring={CYAN}
          dashed
        />
        {second.map((s, i) => (
          <DemoNode
            key={`n${i}`}
            x={cx + s.x}
            y={cy + s.y}
            size={SMALL}
            appear={secondIn[i]}
            initials={s.name ? s.name[0] : ''}
            photo={s.name ? FACES.sam : undefined}
            name={s.name}
            ring="rgba(214,180,119,0.6)"
            small
          />
        ))}

        {/* Highlight glow */}
        {glowAt ? (
          <Animated.View
            style={[
              styles.glow,
              {
                left: cx + glowAt.x - glowAt.size / 2,
                top: cy + glowAt.y - glowAt.size / 2,
                width: glowAt.size,
                height: glowAt.size,
                borderRadius: glowAt.size / 2,
                opacity: glow.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.35, 0.95],
                }),
                transform: [
                  {
                    scale: glow.interpolate({
                      inputRange: [0, 1],
                      outputRange: [1, 1.12],
                    }),
                  },
                ],
              },
            ]}
          />
        ) : null}

        {burst ? (
          <Burst
            key={burst.key}
            x={cx + burst.x}
            y={cy + burst.y}
            color={burst.color}
            reduce={reduce}
          />
        ) : null}

        {/* Intro path dot */}
        <Animated.View
          style={[
            styles.pathDot,
            {
              left: cx - 5,
              top: cy - 5,
              opacity: dotOp,
              transform: [{ translateX: dot.x }, { translateY: dot.y }],
            },
          ]}
        />

        {/* You */}
        <Animated.View
          style={[
            styles.center,
            {
              left: cx - CENTER / 2 - 6,
              top: cy - CENTER / 2 - 6,
              opacity: photoOp,
              transform: [{ scale: photoScale }],
            },
          ]}
        >
          <Avatar
            initials={firstName.slice(0, 1) || 'Y'}
            photo={profile.photo}
            size={CENTER}
            color={Colors.accent}
            glow
          />
        </Animated.View>
      </Animated.View>

      {/* Top bar */}
      <View style={[styles.topBar, { top: insets.top + 8 }]}>
        <View style={{ flex: 1 }} />
        {chapter !== 'finish' ? (
          <Pressable
            onPress={() => void complete()}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Skip walkthrough"
          >
            <Text style={styles.skip}>Skip</Text>
          </Pressable>
        ) : null}
      </View>

      {/* Part 1 copy */}
      <Animated.View
        style={[
          styles.revealCopy,
          {
            bottom: insets.bottom + 40,
            opacity: revealText,
            transform: [
              {
                translateY: revealText.interpolate({
                  inputRange: [0, 1],
                  outputRange: [16, 0],
                }),
              },
            ],
          },
        ]}
        pointerEvents={revealReady && chapter === 'reveal' ? 'auto' : 'none'}
      >
        <Text style={styles.revealTitle}>
          {firstName ? `${firstName}, your Circle starts here.` : 'Your Circle starts here.'}
        </Text>
        <Text style={styles.revealSub}>Let’s bring your world together.</Text>
        <Pressable
          onPress={explore}
          style={({ pressed }) => [styles.cta, pressed && styles.pressed]}
          accessibilityRole="button"
        >
          <Text style={styles.ctaTxt}>Explore my Circle</Text>
        </Pressable>
      </Animated.View>

      {/* Bottom sheet */}
      <Animated.View
        pointerEvents={chapter === 'reveal' ? 'none' : 'auto'}
        style={[
          styles.sheet,
          {
            height: sheetH,
            paddingBottom: insets.bottom + 14,
            transform: [
              {
                translateY: sheetIn.interpolate({
                  inputRange: [0, 1],
                  outputRange: [sheetH + 40, 0],
                }),
              },
            ],
          },
        ]}
      >
        <View style={styles.handle} />
        <View style={styles.sheetHead}>
          <View style={styles.sheetNameRow}>
            <Ionicons name={CHAPTER_ICON[chapter]} size={14} color={CHAPTER_COLOR[chapter]} />
            <Text style={[styles.sheetName, { color: CHAPTER_COLOR[chapter] }]}>
              {CHAPTER_NAME[chapter]}
            </Text>
          </View>
          <Text style={styles.sheetStep}>
            {chapter === 'finish'
              ? 'All set'
              : chapterIndex >= 0
                ? `${chapterIndex + 1} of ${CHAPTERS.length}`
                : ''}
          </Text>
        </View>
        <View style={styles.progress}>
          {CHAPTERS.map((c, i) => (
            <View
              key={c}
              style={[
                styles.progSeg,
                (chapter === 'finish' || i < chapterIndex) && styles.progDone,
              ]}
            >
              {i === chapterIndex ? (
                <Animated.View
                  style={[
                    StyleSheet.absoluteFill,
                    styles.progNow,
                    { transformOrigin: 'left center', transform: [{ scaleX: progFill }] },
                  ]}
                />
              ) : null}
            </View>
          ))}
        </View>

        <Animated.View
          style={{
            flex: 1,
            opacity: flip.interpolate({ inputRange: [-1, 0, 1], outputRange: [0, 1, 0] }),
            transform: [
              { perspective: 900 },
              {
                translateX: flip.interpolate({
                  inputRange: [-1, 0, 1],
                  outputRange: [-48, 0, 48],
                }),
              },
              {
                rotateY: flip.interpolate({
                  inputRange: [-1, 0, 1],
                  outputRange: ['16deg', '0deg', '-16deg'],
                }),
              },
            ],
          }}
        >
          <Animated.View
            style={{
              flex: 1,
              opacity: focus.interpolate({ inputRange: [0, 1], outputRange: [1, 0.32] }),
            }}
          >
          <ScrollView
            ref={sheetScroll}
            style={{ flex: 1 }}
            contentContainerStyle={styles.sheetBody}
            showsVerticalScrollIndicator={false}
            bounces={false}
            scrollEventThrottle={32}
            onLayout={(e) => {
              scrollBox.current.layout = e.nativeEvent.layout.height;
              measureMore();
            }}
            onContentSizeChange={(_, h) => {
              scrollBox.current.content = h;
              measureMore();
            }}
            onScroll={(e) => {
              scrollBox.current.y = e.nativeEvent.contentOffset.y;
              measureMore();
            }}
          >
            {chapter === 'known' ? (
              <>
                <Text style={styles.h1}>Start with people you know.</Text>
                <Text style={styles.lead}>When they add you back, you’re both in Circle.</Text>
                <View style={styles.contactRow}>
                  <Initials text="MC" photo={FACES.maya} ring={knownStep === 2 ? GREEN : GREY} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.contactName}>Maya Chen</Text>
                    <Text style={styles.contactSub}>
                      {knownStep === 0
                        ? 'From your contacts'
                        : knownStep === 1
                          ? 'Known. Waiting for Maya…'
                          : 'Maya added you back'}
                    </Text>
                  </View>
                  {knownStep === 0 ? (
                    <Blip active color={Colors.accent} reduce={reduce}>
                      <Pressable
                        onPress={addToKnown}
                        style={({ pressed }) => [styles.pill, pressed && styles.pressed]}
                        accessibilityRole="button"
                      >
                        <Text style={styles.pillTxt}>Add to Known</Text>
                      </Pressable>
                    </Blip>
                  ) : (
                    <Ionicons
                      name={knownStep === 2 ? 'checkmark-circle' : 'time-outline'}
                      size={22}
                      color={knownStep === 2 ? GREEN : GREY}
                    />
                  )}
                </View>
                {knownStep === 2 ? (
                  <Success color={GREEN} text="You’re now in each other’s Circle." />
                ) : null}
              </>
            ) : null}

            {chapter === 'circle' ? (
              <>
                <Text style={styles.h1}>Met in person? Connect instantly.</Text>
                <Text style={styles.lead}>Scan a QR or swap a phrase.</Text>
                <View style={styles.tiles}>
                  <View style={styles.tile}>
                    <Ionicons name="qr-code-outline" size={32} color={Colors.text} />
                    {circleStep === 1 ? (
                      <Animated.View
                        style={[
                          styles.scanLine,
                          {
                            transform: [
                              {
                                translateY: scan.interpolate({
                                  inputRange: [0, 1],
                                  outputRange: [-18, 18],
                                }),
                              },
                            ],
                          },
                        ]}
                      />
                    ) : null}
                    <View style={styles.tileCapRow}>
                      <Ionicons name="qr-code-outline" size={11} color={Colors.textMuted} />
                      <Text style={styles.tileCap}>QR code</Text>
                    </View>
                  </View>
                  <View style={styles.tile}>
                    <Text style={styles.phrase}>
                      amber{'\n'}river{'\n'}nine
                    </Text>
                    <View style={styles.tileCapRow}>
                      <Ionicons
                        name="chatbubble-ellipses-outline"
                        size={11}
                        color={Colors.textMuted}
                      />
                      <Text style={styles.tileCap}>Live phrase</Text>
                    </View>
                  </View>
                </View>
                {circleStep < 2 ? (
                  <Blip active={circleStep === 0} color={GREEN} spread={1.1} reduce={reduce}>
                    <Pressable
                      onPress={simulateScan}
                      disabled={circleStep === 1}
                      style={({ pressed }) => [
                        styles.cta,
                        styles.ctaGreen,
                        pressed && styles.pressed,
                        circleStep === 1 && { opacity: 0.7 },
                      ]}
                      accessibilityRole="button"
                    >
                      <Text style={styles.ctaTxt}>
                        {circleStep === 1 ? 'Scanning…' : 'Scan Jordan’s code'}
                      </Text>
                    </Pressable>
                  </Blip>
                ) : (
                  <Success color={GREEN} text="Connected. Welcome to each other’s Circle." />
                )}
              </>
            ) : null}

            {chapter === 'pulse' ? (
              <>
                <Text style={styles.h1}>Let new people message you.</Text>
                <Text style={styles.lead}>Share a link. Only topics you allow get through.</Text>

                <View style={styles.linkRow}>
                  <Ionicons name="link" size={16} color={CYAN} />
                  <Text style={styles.linkTxt} numberOfLines={1}>
                    {pulseLinked ? 'circle.app/p/pl-7f3a2c' : 'Your Pulse link'}
                  </Text>
                  {!pulseLinked ? (
                    <Blip active color={CYAN} reduce={reduce}>
                      <Pressable
                        onPress={generateLink}
                        style={({ pressed }) => [
                          styles.pill,
                          styles.pillCyan,
                          pressed && styles.pressed,
                        ]}
                        accessibilityRole="button"
                      >
                        <Text style={styles.pillTxt}>Generate</Text>
                      </Pressable>
                    </Blip>
                  ) : (
                    <Ionicons name="checkmark-circle" size={20} color={CYAN} />
                  )}
                </View>

                {pulseLinked ? (
                  <>
                    <Text style={styles.miniLabel}>You accept</Text>
                    <View style={styles.chips}>
                      {(
                        [
                          ['Catch up', true],
                          ['Work', true],
                          ['Introductions', true],
                          ['Events', false],
                        ] as const
                      ).map(([label, on]) => (
                        <View key={label} style={[styles.chip, !on && styles.chipOff]}>
                          <Ionicons
                            name={on ? 'checkmark' : 'close'}
                            size={12}
                            color={on ? CYAN : Colors.textMuted}
                          />
                          <Text style={[styles.chipTxt, !on && styles.chipTxtOff]}>{label}</Text>
                        </View>
                      ))}
                    </View>

                    <Text style={styles.hint}>Try it as Alex:</Text>

                    {pulseOk || pulseBlocked ? (
                      <View style={styles.chat}>
                        {pulseOk ? (
                          <View style={styles.bubble}>
                            <Text style={styles.bubbleFrom}>Alex</Text>
                            <Text style={styles.bubbleTxt}>Want to catch up this week?</Text>
                            <Text style={styles.bubbleMeta}>Delivered · Catch up</Text>
                          </View>
                        ) : null}
                        {pulseBlocked ? (
                          <View style={[styles.bubble, styles.bubbleBlocked]}>
                            <Text style={styles.bubbleFrom}>Alex</Text>
                            <Text style={[styles.bubbleTxt, { color: Colors.textMuted }]}>
                              Come to my launch party?
                            </Text>
                            <Text style={[styles.bubbleMeta, { color: Colors.textMuted }]}>
                              Held back. You’re not open to Events.
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    ) : null}

                    {!pulseOk || !pulseBlocked ? (
                      <View style={styles.sendRow}>
                        {!pulseOk ? (
                          <Blip
                            active
                            color={CYAN}
                            spread={1.12}
                            reduce={reduce}
                            style={{ flex: 1 }}
                          >
                            <Pressable
                              onPress={sendOk}
                              style={({ pressed }) => [styles.sendBtn, pressed && styles.pressed]}
                              accessibilityRole="button"
                            >
                              <Ionicons name="chatbubble-ellipses" size={13} color={Colors.bg} />
                              <Text style={styles.sendTxt}>A catch up</Text>
                            </Pressable>
                          </Blip>
                        ) : null}
                        {!pulseBlocked ? (
                          <Blip
                            active={pulseOk}
                            color={Colors.text}
                            spread={1.12}
                            reduce={reduce}
                            style={{ flex: 1 }}
                          >
                            <Pressable
                              onPress={sendBlocked}
                              style={({ pressed }) => [
                                styles.sendBtn,
                                styles.sendBtnGhost,
                                pressed && styles.pressed,
                              ]}
                              accessibilityRole="button"
                            >
                              <Ionicons name="calendar-outline" size={13} color={Colors.text} />
                              <Text style={[styles.sendTxt, { color: Colors.text }]}>
                                An event invite
                              </Text>
                            </Pressable>
                          </Blip>
                        ) : null}
                      </View>
                    ) : null}

                    {pulseOk && pulseBlocked ? (
                      <Success color={CYAN} text="Your conversations. Your boundaries." />
                    ) : null}
                  </>
                ) : null}
              </>
            ) : null}

            {chapter === 'discover' ? (
              <>
                <Text style={styles.h1}>Your network goes beyond your Circle.</Text>
                <View style={styles.rows}>
                  <LayerRow color={GREY} dashed title="Known" body="People you added" />
                  <LayerRow color={GREEN} title="Circle" body="People you’re connected with" />
                  <LayerRow
                    color={Colors.accent}
                    title="In Network"
                    body="Their friends, one step away"
                  />
                </View>
                {!discoverShown ? (
                  <Blip active color={Colors.accent} spread={1.1} reduce={reduce}>
                    <Pressable
                      onPress={showReach}
                      style={({ pressed }) => [
                        styles.cta,
                        styles.ctaSoft,
                        pressed && styles.pressed,
                      ]}
                      accessibilityRole="button"
                    >
                      <Text style={[styles.ctaTxt, { color: Colors.accent }]}>
                        How do I reach Sam?
                      </Text>
                    </Pressable>
                  </Blip>
                ) : (
                  <Success
                    color={Colors.accent}
                    text="Sam is Maya’s friend. Ask Maya to introduce you."
                  />
                )}
              </>
            ) : null}

            {chapter === 'intros' ? (
              <>
                <Text style={styles.h1}>Turn connections into opportunities.</Text>
                <PillGlide
                  items={[
                    { key: 'received', label: 'Received' },
                    { key: 'sent', label: 'Sent' },
                    { key: 'pulse', label: 'Pulse' },
                  ]}
                  value={introTab}
                  onChange={(k) => {
                    hapticLight();
                    setIntroTab(k);
                  }}
                />
                <View style={styles.introCard}>
                  <Ionicons
                    name={
                      introTab === 'received'
                        ? 'arrow-down-circle-outline'
                        : introTab === 'sent'
                          ? 'arrow-up-circle-outline'
                          : 'pulse-outline'
                    }
                    size={22}
                    color={Colors.accent}
                  />
                  <Text style={styles.introTxt}>
                    {introTab === 'received'
                      ? 'People asking you to introduce them, or to meet you.'
                      : introTab === 'sent'
                        ? 'Intros you asked for, and whether they said yes.'
                        : 'Pulse messages you sent to people outside your Circle.'}
                  </Text>
                </View>
              </>
            ) : null}

            {chapter === 'finish' ? (
              <View style={styles.finish}>
                <Text style={[styles.h1, { textAlign: 'center' }]}>Your world is waiting.</Text>
                <Text style={[styles.lead, { textAlign: 'center' }]}>
                  Start bringing your people together.
                </Text>
              </View>
            ) : null}
          </ScrollView>
          {moreBelow ? (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.moreHint,
                {
                  transform: [
                    { translateY: hintBob.interpolate({ inputRange: [0, 1], outputRange: [0, 4] }) },
                  ],
                },
              ]}
            >
              <Ionicons name="chevron-down" size={18} color="rgba(244,240,232,0.42)" />
            </Animated.View>
          ) : null}
          </Animated.View>

          <View style={styles.footer}>
            {chapter === 'finish' ? (
              <Blip active color={Colors.accent} spread={1.1} reduce={reduce}>
                <Pressable
                  onPress={() => void complete()}
                  style={({ pressed }) => [styles.cta, pressed && styles.pressed]}
                  accessibilityRole="button"
                >
                  <Text style={styles.ctaTxt}>Let’s build my Circle</Text>
                </Pressable>
              </Blip>
            ) : (
              <Pressable
                onPress={next}
                disabled={!canContinue}
                style={({ pressed }) => [
                  styles.cta,
                  !canContinue && styles.ctaIdle,
                  pressed && canContinue && styles.pressed,
                ]}
                accessibilityRole="button"
                accessibilityState={{ disabled: !canContinue }}
              >
                <Text style={[styles.ctaTxt, !canContinue && styles.ctaTxtIdle]}>Continue</Text>
              </Pressable>
            )}
          </View>
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}

function Spoke({
  cx,
  cy,
  from,
  to,
  progress,
  color,
  thick,
}: {
  cx: number;
  cy: number;
  from: { x: number; y: number };
  to: { x: number; y: number };
  progress: Animated.Value;
  color: string | Animated.AnimatedInterpolation<string>;
  thick?: boolean;
}) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  const ang = Math.atan2(dy, dx);
  const h = thick ? 2 : 1;
  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: cx + from.x,
        top: cy + from.y - h / 2,
        width: len,
        height: h,
        borderRadius: h,
        backgroundColor: color,
        opacity: progress,
        transformOrigin: 'left center',
        transform: [{ rotate: `${ang}rad` }, { scaleX: progress }],
      }}
    />
  );
}

function DemoNode({
  x,
  y,
  size,
  appear,
  initials,
  name,
  ring,
  dashed,
  dashedFade,
  small,
  photo,
  labelAbove,
}: {
  photo?: string;
  labelAbove?: boolean;
  x: number;
  y: number;
  size: number;
  appear: Animated.Value;
  initials: string;
  name?: string;
  ring: string | Animated.AnimatedInterpolation<string>;
  dashed?: boolean;
  dashedFade?: Animated.Value;
  small?: boolean;
}) {
  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: x - size / 2,
        top: y - size / 2,
        width: size,
        alignItems: 'center',
        opacity: appear,
        transform: [
          {
            scale: appear.interpolate({
              inputRange: [0, 1],
              outputRange: [0.4, 1],
            }),
          },
        ],
      }}
    >
      <Animated.View
        style={[
          styles.person,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            borderColor: ring,
            borderStyle: dashed ? 'dashed' : 'solid',
          },
        ]}
      >
        {dashedFade ? (
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              {
                borderRadius: size / 2,
                borderWidth: 1.5,
                borderStyle: 'dashed',
                borderColor: GREY,
                margin: -1.5,
                opacity: dashedFade.interpolate({
                  inputRange: [0, 1],
                  outputRange: [1, 0],
                }),
              },
            ]}
          />
        ) : null}
        <Text style={[styles.personTxt, small && { fontSize: 11 }]}>{initials}</Text>
        {photo ? (
          <Image
            source={{ uri: photo }}
            style={[StyleSheet.absoluteFill, { margin: 2, borderRadius: size / 2 }]}
          />
        ) : null}
      </Animated.View>
      {name ? (
        <View
          pointerEvents="none"
          style={[
            styles.personLabel,
            { left: (size - 120) / 2 },
            labelAbove ? { bottom: size + 5 } : { top: size + 5 },
          ]}
        >
          <Text style={styles.personName} numberOfLines={1}>
            {name}
          </Text>
        </View>
      ) : null}
    </Animated.View>
  );
}

function Burst({ x, y, color, reduce }: { x: number; y: number; color: string; reduce: boolean }) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce) return;
    Animated.timing(v, {
      toValue: 1,
      duration: 700,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [v, reduce]);
  if (reduce) return null;
  const size = 70;
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', left: x - size / 2, top: y - size / 2 }}
    >
      <Animated.View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: 2,
          borderColor: color,
          opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.9, 0] }),
          transform: [
            {
              scale: v.interpolate({
                inputRange: [0, 1],
                outputRange: [0.5, 1.7],
              }),
            },
          ],
        }}
      />
      {[0, 60, 120, 180, 240, 300].map((deg) => {
        const a = (deg * Math.PI) / 180;
        return (
          <Animated.View
            key={deg}
            style={{
              position: 'absolute',
              left: size / 2 - 2,
              top: size / 2 - 2,
              width: 4,
              height: 4,
              borderRadius: 2,
              backgroundColor: color,
              opacity: v.interpolate({
                inputRange: [0, 0.2, 1],
                outputRange: [0, 1, 0],
              }),
              transform: [
                {
                  translateX: v.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, Math.cos(a) * 46],
                  }),
                },
                {
                  translateY: v.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, Math.sin(a) * 46],
                  }),
                },
              ],
            }}
          />
        );
      })}
    </View>
  );
}

/** Pulsing ring that points at the one control to tap next. */
function Blip({
  active,
  color,
  spread = 1.3,
  reduce,
  style,
  children,
}: {
  active: boolean;
  color: string;
  spread?: number;
  reduce: boolean;
  style?: ViewStyle;
  children: React.ReactNode;
}) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    v.setValue(0);
    if (!active || reduce) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, {
          toValue: 1,
          duration: 1500,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.delay(150),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [active, reduce, v]);
  const ring = (start: number, peak: number) => ({
    borderRadius: 999,
    borderWidth: 2.5,
    borderColor: color,
    opacity: v.interpolate({
      inputRange: [0, start, 1],
      outputRange: [start ? 0 : peak, peak, 0],
    }),
    transform: [
      {
        scale: v.interpolate({
          inputRange: [0, start, 1],
          outputRange: [1, 1, spread],
        }),
      },
    ],
  });
  return (
    <View
      style={[
        style,
        active && {
          shadowColor: color,
          shadowOpacity: 0.75,
          shadowRadius: 14,
          shadowOffset: { width: 0, height: 0 },
        },
      ]}
    >
      {active && !reduce ? (
        <>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, ring(0, 0.9)]} />
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, ring(0.35, 0.6)]} />
        </>
      ) : null}
      {active && reduce ? (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { borderRadius: 999, borderWidth: 2, borderColor: color },
          ]}
        />
      ) : null}
      <Animated.View
        style={
          active && !reduce
            ? {
                transform: [
                  {
                    scale: v.interpolate({
                      inputRange: [0, 0.3, 1],
                      outputRange: [1, 1.04, 1],
                    }),
                  },
                ],
              }
            : undefined
        }
      >
        {children}
      </Animated.View>
    </View>
  );
}

function Initials({ text, ring, photo }: { text: string; ring: string; photo?: string }) {
  return (
    <View style={[styles.person, { width: 40, height: 40, borderRadius: 20, borderColor: ring }]}>
      <Text style={styles.personTxt}>{text}</Text>
      {photo ? (
        <Image
          source={{ uri: photo }}
          style={[StyleSheet.absoluteFill, { margin: 2, borderRadius: 18 }]}
        />
      ) : null}
    </View>
  );
}

function LayerRow({
  color,
  title,
  body,
  dashed,
}: {
  color: string;
  title: string;
  body: string;
  dashed?: boolean;
}) {
  return (
    <View style={styles.layerRow}>
      <View
        style={[
          styles.legendRing,
          { borderColor: color, borderStyle: dashed ? 'dashed' : 'solid' },
        ]}
      />
      <Text style={styles.layerTitle}>{title}</Text>
      <Text style={styles.layerBody}>{body}</Text>
    </View>
  );
}

function Success({ color, text }: { color: string; text: string }) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.spring(v, {
      toValue: 1,
      friction: 6,
      tension: 90,
      useNativeDriver: true,
    }).start();
  }, [v]);
  return (
    <Animated.View
      style={[
        styles.success,
        {
          borderColor: color + '55',
          backgroundColor: color + '14',
          opacity: v,
          transform: [
            {
              scale: v.interpolate({
                inputRange: [0, 1],
                outputRange: [0.92, 1],
              }),
            },
          ],
        },
      ]}
    >
      <Ionicons name="sparkles" size={15} color={color} />
      <Text style={[styles.successTxt, { color }]}>{text}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  ring: {
    position: 'absolute',
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.45)',
  },
  ringOuter: {
    borderStyle: 'dashed',
    borderColor: 'rgba(214,180,119,0.35)',
  },
  node: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptySeat: {
    borderWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: GREY,
    backgroundColor: 'rgba(11,11,11,0.5)',
  },
  plus: {
    color: 'rgba(163,158,150,0.8)',
    fontSize: 20,
    fontWeight: '300',
    marginTop: -1,
  },
  person: {
    overflow: 'hidden',
    borderWidth: 1.5,
    backgroundColor: Colors.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  personTxt: { color: Colors.text, fontFamily: Fonts.sansSemi, fontSize: 14 },
  personLabel: { position: 'absolute', width: 120, alignItems: 'center' },
  personName: {
    overflow: 'hidden',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: 'rgba(12,11,10,0.88)',
    color: Colors.textSecondary,
    fontFamily: Fonts.sansMedium,
    fontSize: 11,
  },
  glow: {
    position: 'absolute',
    borderWidth: 1.5,
    borderColor: Colors.accent,
    backgroundColor: 'rgba(214,180,119,0.1)',
    shadowColor: Colors.accent,
    shadowOpacity: 0.6,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
  },
  pathDot: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: Colors.accent,
    shadowColor: Colors.accent,
    shadowOpacity: 0.9,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  center: {
    position: 'absolute',
    padding: 4,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: Colors.accent,
    backgroundColor: Colors.bg,
  },
  topBar: {
    position: 'absolute',
    left: 20,
    right: 20,
    flexDirection: 'row',
    alignItems: 'center',
    zIndex: 10,
  },
  skip: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sansMedium,
    fontSize: 14,
  },
  revealCopy: {
    position: 'absolute',
    left: 28,
    right: 28,
    alignItems: 'center',
    gap: 8,
  },
  revealTitle: {
    color: Colors.text,
    fontFamily: Fonts.serifBold,
    fontSize: 28,
    letterSpacing: -0.5,
    textAlign: 'center',
  },
  revealSub: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sans,
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 18,
  },
  cta: {
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 15,
    borderRadius: Radii.full,
    backgroundColor: Colors.accent,
  },
  ctaGreen: { backgroundColor: GREEN },
  ctaIdle: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: 'rgba(244,240,232,0.12)',
  },
  ctaTxt: { color: Colors.bg, fontFamily: Fonts.sansSemi, fontSize: 15 },
  ctaTxtIdle: { color: Colors.textMuted },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(22,20,18,0.97)',
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: 'rgba(214,180,119,0.16)',
    paddingTop: 10,
    paddingHorizontal: 22,
    shadowColor: '#000',
    shadowOpacity: 0.55,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: -10 },
    elevation: 16,
  },
  handle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(244,240,232,0.14)',
    marginBottom: 12,
  },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sheetStep: {
    color: Colors.textMuted,
    fontFamily: Fonts.sansMedium,
    fontSize: 12,
  },
  sheetNameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  sheetName: {
    fontFamily: Fonts.sansSemi,
    fontSize: 11,
    letterSpacing: 1.1,
    textTransform: 'uppercase',
  },
  progress: { flexDirection: 'row', gap: 5, marginBottom: 14 },
  progSeg: {
    overflow: 'hidden',
    flex: 1,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(244,240,232,0.08)',
  },
  progDone: { backgroundColor: 'rgba(214,180,119,0.55)' },
  progNow: { backgroundColor: Colors.accent, borderRadius: 2 },
  sheetBody: { gap: 10, paddingBottom: 10 },
  moreHint: {
    position: 'absolute',
    bottom: 2,
    alignSelf: 'center',
  },
  footer: {
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(244,240,232,0.06)',
  },
  hint: { color: Colors.textSecondary, fontFamily: Fonts.sans, fontSize: 13 },
  ctaSoft: {
    backgroundColor: 'rgba(214,180,119,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.4)',
  },
  h1: {
    color: Colors.text,
    fontFamily: Fonts.serifBold,
    fontSize: 20,
    lineHeight: 25,
    letterSpacing: -0.3,
  },
  lead: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sans,
    fontSize: 13,
    lineHeight: 18,
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    paddingHorizontal: 11,
    borderRadius: 16,
    backgroundColor: 'rgba(244,240,232,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(244,240,232,0.07)',
  },
  contactName: { color: Colors.text, fontFamily: Fonts.sansSemi, fontSize: 15 },
  contactSub: {
    color: Colors.textMuted,
    fontFamily: Fonts.sans,
    fontSize: 12,
    marginTop: 2,
  },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: Radii.full,
    backgroundColor: Colors.accent,
  },
  pillCyan: { backgroundColor: CYAN },
  pillTxt: { color: Colors.bg, fontFamily: Fonts.sansSemi, fontSize: 13 },
  legend: { flexDirection: 'row', gap: 18 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  legendRing: { width: 12, height: 12, borderRadius: 6, borderWidth: 1.5 },
  legendTxt: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sans,
    fontSize: 12,
  },
  success: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 14,
    borderWidth: 1,
  },
  successTxt: { flex: 1, fontFamily: Fonts.sansSemi, fontSize: 14 },
  tiles: { flexDirection: 'row', gap: 10 },
  tile: {
    flex: 1,
    height: 84,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: 'rgba(244,240,232,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(244,240,232,0.07)',
    overflow: 'hidden',
  },
  tileCapRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  tileCap: {
    color: Colors.textMuted,
    fontFamily: Fonts.sansMedium,
    fontSize: 11,
  },
  phrase: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 15,
    lineHeight: 20,
    textAlign: 'center',
  },
  scanLine: {
    position: 'absolute',
    left: 18,
    right: 18,
    top: 32,
    height: 2,
    borderRadius: 1,
    backgroundColor: GREEN,
    shadowColor: GREEN,
    shadowOpacity: 0.9,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: Colors.cyanSoft,
    borderWidth: 1,
    borderColor: 'rgba(126,184,201,0.3)',
  },
  linkTxt: {
    flex: 1,
    color: Colors.text,
    fontFamily: Fonts.sansMedium,
    fontSize: 13,
  },
  miniLabel: {
    color: Colors.textMuted,
    fontFamily: Fonts.sansSemi,
    fontSize: 11,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: 'rgba(126,184,201,0.35)',
  },
  chipOff: { borderColor: 'rgba(244,240,232,0.08)' },
  bubbleBlocked: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(244,240,232,0.16)',
  },
  bubbleFrom: {
    color: CYAN,
    fontFamily: Fonts.sansSemi,
    fontSize: 11,
    marginBottom: 2,
  },
  bubbleTxt: { color: Colors.text, fontFamily: Fonts.sans, fontSize: 14 },
  bubbleMeta: {
    marginTop: 3,
    color: CYAN,
    fontFamily: Fonts.sansMedium,
    fontSize: 11,
  },
  sendRow: { flexDirection: 'row', gap: 8 },
  sendBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: Radii.full,
    backgroundColor: CYAN,
  },
  sendBtnGhost: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: 'rgba(244,240,232,0.15)',
  },
  sendTxt: { color: Colors.bg, fontFamily: Fonts.sansSemi, fontSize: 13 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 6 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  factTxt: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sans,
    fontSize: 12,
  },
  rows: { gap: 10 },
  layerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  layerTitle: {
    width: 82,
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 14,
  },
  layerBody: {
    flex: 1,
    color: Colors.textSecondary,
    fontFamily: Fonts.sans,
    fontSize: 13,
  },
  chipTxt: { color: Colors.text, fontFamily: Fonts.sansMedium, fontSize: 12 },
  chipTxtOff: { color: Colors.textMuted, textDecorationLine: 'line-through' },
  chat: { gap: 8 },
  bubble: {
    alignSelf: 'flex-start',
    maxWidth: '86%',
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 16,
    borderTopLeftRadius: 5,
    backgroundColor: 'rgba(126,184,201,0.16)',
  },
  introCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 18,
    backgroundColor: 'rgba(244,240,232,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(244,240,232,0.07)',
  },
  introTxt: {
    flex: 1,
    color: Colors.text,
    fontFamily: Fonts.sansMedium,
    fontSize: 14,
  },
  finish: { flex: 1, justifyContent: 'center', gap: 8, paddingTop: 24 },
});
