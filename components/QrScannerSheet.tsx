import React, { useRef } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PrimaryButton } from '@/components/ui';
import { Colors, Fonts, Radii } from '@/constants/theme';

const FRAME = 240;

/** Full-screen QR scanner. Imports expo-camera, so load it only through `lib/qrScanner`. */
export function QrScannerSheet({
  visible,
  onClose,
  onScanned,
}: {
  visible: boolean;
  onClose: () => void;
  onScanned: (data: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const handled = useRef(false);

  const onShow = () => {
    handled.current = false;
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onShow={onShow}
      onRequestClose={onClose}
    >
      <View style={styles.page}>
        {permission?.granted ? (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => {
              if (handled.current || !data) return;
              handled.current = true;
              onScanned(data);
            }}
          />
        ) : null}

        <View style={[styles.top, { paddingTop: insets.top + 12 }]}>
          <Pressable
            onPress={onClose}
            hitSlop={12}
            style={styles.close}
            accessibilityRole="button"
            accessibilityLabel="Close scanner"
          >
            <Ionicons name="close" size={22} color={Colors.text} />
          </Pressable>
        </View>

        {permission?.granted ? (
          <View style={styles.center} pointerEvents="none">
            <View style={styles.frame} />
            <Text style={styles.hint}>Point at their Circle QR code</Text>
          </View>
        ) : (
          <View style={styles.center}>
            <Ionicons name="qr-code-outline" size={44} color={Colors.accent} />
            <Text style={styles.askTitle}>Scan their code</Text>
            <Text style={styles.askBody}>
              {permission && !permission.canAskAgain
                ? 'Camera access is off for Circle. Turn it on in Settings, or type their code instead.'
                : 'Circle needs the camera to read their QR code. Nothing is recorded.'}
            </Text>
            {permission?.canAskAgain !== false ? (
              <PrimaryButton
                title="Allow camera"
                onPress={() => void requestPermission()}
                style={{ alignSelf: 'stretch', marginTop: 18 }}
              />
            ) : null}
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#000' },
  top: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    paddingHorizontal: 16,
    zIndex: 2,
  },
  close: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  frame: {
    width: FRAME,
    height: FRAME,
    borderRadius: Radii.xl,
    borderWidth: 2,
    borderColor: Colors.accent,
  },
  hint: {
    marginTop: 18,
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 15,
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowRadius: 6,
  },
  askTitle: {
    marginTop: 14,
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 20,
  },
  askBody: {
    marginTop: 8,
    color: Colors.textSecondary,
    fontFamily: Fonts.sans,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
});
