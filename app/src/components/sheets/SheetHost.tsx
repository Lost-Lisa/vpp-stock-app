import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, type } from '../../theme/tokens';
import { Icon } from '../Icon';
import { Label, Pair } from '../ui';
import { DeliverySheet } from './DeliverySheet';
import { DriverSheet } from './DriverSheet';
import { ExpenseSheet } from './ExpenseSheet';
import { CustomerSheet } from './CustomerSheet';
import { PartnerSheet } from './PartnerSheet';
import { ProductSheet } from './ProductSheet';
import { GroupSheet } from './GroupSheet';
import { ResetSheet } from './ResetSheet';
import { PaymentSheet } from './PaymentSheet';
import { QuickSaleSheet } from '../QuickSale';
import { StockCountSheet } from './StockCountSheet';
import { ProductionSheet } from './ProductionSheet';
import { SettleSheet } from './SettleSheet';
import { ProfileSheet } from './ProfileSheet';
import { StartDateSheet } from './StartDateSheet';
import { UserSheet } from './UserSheet';
import { ShowcaseSheet } from './ShowcaseSheet';
import { WeatherSheet } from './WeatherSheet';
import { Material, MoveType, Purchase } from '../../store/materials';
import { MaterialPhotoSheet } from './MaterialPhotoSheet';
import { RecipeSheet } from './RecipeSheet';
import { ProdUseSheet } from './ProdUseSheet';
import { ProdUse, Recipe } from '../../store/recipes';
import { PurchaseSheet } from './PurchaseSheet';
import { ReceiveSheet } from './ReceiveSheet';
import { MaterialUseSheet } from './MaterialUseSheet';
import { MaterialSheet } from './MaterialSheet';
import { Customer, Driver, Member, Product, ProductGroup, ProductId } from '../../store/types';
import { StockKind } from '../../store/store';

export type SheetRequest =
  | { kind: 'production'; mode?: StockKind; productId?: ProductId }
  | { kind: 'stockcount'; productId?: ProductId }
  | { kind: 'payment'; customer?: string; amount?: number }
  | { kind: 'expense' }
  | { kind: 'quicksale' }
  | { kind: 'settle'; partnerId: string }
  | { kind: 'user'; user?: Member }
  | { kind: 'partner'; partnerId: string; onSaved?: () => void }
  | { kind: 'profile' }
  | { kind: 'delivery'; saleId: string }
  | { kind: 'driver'; driver?: Driver }
  | { kind: 'customer'; customer: Customer }
  | { kind: 'startDate' }
  | { kind: 'product'; product?: Product; copyOf?: Product; batchId?: string }
  | { kind: 'group'; group: ProductGroup }
  | { kind: 'reset' }
  | { kind: 'weather' }
  | { kind: 'showcase' }
  | { kind: 'purchase'; materialId?: string; qty?: number }
  | { kind: 'receive'; purchase: Purchase }
  | { kind: 'materialUse'; materialId?: string; mode?: MoveType }
  | { kind: 'material'; material?: Material }
  | { kind: 'materialPhoto'; material: Material }
  | { kind: 'recipe'; recipe?: Recipe; productId?: string }
  | { kind: 'prodUse'; use: ProdUse };

interface SheetApi {
  open: (req: SheetRequest) => void;
  close: () => void;
}

const SheetContext = createContext<SheetApi | null>(null);

export function useSheets(): SheetApi {
  const ctx = useContext(SheetContext);
  if (!ctx) throw new Error('useSheets must be used inside <SheetHost>');
  return ctx;
}

export function SheetHost({ children }: { children: React.ReactNode }) {
  const [req, setReq] = useState<SheetRequest | null>(null);
  const [seq, setSeq] = useState(0);
  const close = useCallback(() => setReq(null), []);
  const open = useCallback((r: SheetRequest) => {
    setSeq((n) => n + 1); // fresh form state for every open
    setReq(r);
  }, []);
  const api = useMemo<SheetApi>(() => ({ open, close }), [open, close]);

  return (
    <SheetContext.Provider value={api}>
      {children}
      <Modal
        visible={req !== null}
        transparent
        animationType="slide"
        onRequestClose={close}
        statusBarTranslucent
      >
        {req ? <SheetBody key={seq} req={req} onClose={close} /> : null}
      </Modal>
    </SheetContext.Provider>
  );
}

const TITLES: Record<SheetRequest['kind'], { hi: string; en: string }> = {
  production: { hi: 'स्टॉक एंट्री', en: 'Stock entry' },
  stockcount: { hi: 'स्टॉक गिनती', en: 'Stock check' },
  payment: { hi: 'भुगतान जोड़ें', en: 'Add payment' },
  expense: { hi: 'खर्च जोड़ें', en: 'Add expense' },
  quicksale: { hi: 'तुरंत बिक्री', en: 'Quick sale' },
  settle: { hi: 'वापसी दर्ज करें', en: 'Settle' },
  user: { hi: 'यूज़र', en: 'User' },
  partner: { hi: 'साझेदार का नाम', en: 'Partner name' },
  profile: { hi: 'मेरी प्रोफ़ाइल', en: 'My profile' },
  delivery: { hi: 'डिलीवरी जोड़ें', en: 'Add delivery' },
  driver: { hi: 'ड्राइवर', en: 'Driver' },
  customer: { hi: 'ग्राहक', en: 'Customer' },
  startDate: { hi: 'डेटा कब से गिनें', en: 'Count data from' },
  product: { hi: 'उत्पाद', en: 'Product' },
  group: { hi: 'उत्पाद समूह', en: 'Product group' },
  reset: { hi: 'डेटा रीसेट', en: 'Reset data' },
  weather: { hi: 'मौसम की जगह', en: 'Weather place' },
  showcase: { hi: 'शोकेस पेज', en: 'Showcase page' },
  purchase: { hi: 'कच्चा माल खरीद', en: 'Raw material purchase' },
  receive: { hi: 'माल आया', en: 'Mark delivered' },
  materialUse: { hi: 'कच्चा माल स्टॉक', en: 'Raw material stock' },
  material: { hi: 'नया सामान', en: 'New material' },
  materialPhoto: { hi: 'सामान की फ़ोटो', en: 'Material photo' },
  recipe: { hi: 'कच्चा माल अनुपात', en: 'Raw material recipe' },
  prodUse: { hi: 'उत्पादन में लगा माल', en: 'Material used in production' },
};

function SheetBody({ req, onClose }: { req: SheetRequest; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const title = TITLES[req.kind];
  return (
    // The Modal is its own view hierarchy, so it needs its own inset handling (below).
    <KeyboardAvoidingView behavior="padding" style={styles.root}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { paddingBottom: 16 + insets.bottom }]}>
        <View style={styles.handle} />
        <View style={styles.head}>
          <View>
            <Pair hi={title.hi} en={title.en} />
          </View>
          <Pressable
            onPress={onClose}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Close"
            style={styles.close}
          >
            <Icon name="x" size={22} color={colors.foreground} />
          </Pressable>
        </View>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          {req.kind === 'stockcount' ? <StockCountSheet productId={req.productId} onDone={onClose} /> : null}
          {req.kind === 'production' ? <ProductionSheet onDone={onClose} mode={req.mode} productId={req.productId} /> : null}
          {req.kind === 'payment' ? <PaymentSheet initialCustomer={req.customer} initialAmount={req.amount} onDone={onClose} /> : null}
          {req.kind === 'expense' ? <ExpenseSheet onDone={onClose} /> : null}
          {req.kind === 'quicksale' ? <QuickSaleSheet onDone={onClose} /> : null}
          {req.kind === 'settle' ? <SettleSheet partnerId={req.partnerId} onDone={onClose} /> : null}
          {req.kind === 'user' ? <UserSheet user={req.user} onDone={onClose} /> : null}
          {req.kind === 'partner' ? (
            <PartnerSheet partnerId={req.partnerId} onSaved={req.onSaved} onDone={onClose} />
          ) : null}
          {req.kind === 'profile' ? <ProfileSheet onDone={onClose} /> : null}
          {req.kind === 'delivery' ? <DeliverySheet saleId={req.saleId} onDone={onClose} /> : null}
          {req.kind === 'driver' ? <DriverSheet driver={req.driver} onDone={onClose} /> : null}
          {req.kind === 'customer' ? <CustomerSheet customer={req.customer} onDone={onClose} /> : null}
          {req.kind === 'startDate' ? <StartDateSheet onDone={onClose} /> : null}
          {req.kind === 'product' ? <ProductSheet product={req.product} copyOf={req.copyOf} batchId={req.batchId} onDone={onClose} /> : null}
          {req.kind === 'group' ? <GroupSheet group={req.group} onDone={onClose} /> : null}
          {req.kind === 'reset' ? <ResetSheet onDone={onClose} /> : null}
          {req.kind === 'weather' ? <WeatherSheet onDone={onClose} /> : null}
          {req.kind === 'showcase' ? <ShowcaseSheet onDone={onClose} /> : null}
          {req.kind === 'purchase' ? <PurchaseSheet materialId={req.materialId} qty={req.qty} onDone={onClose} /> : null}
          {req.kind === 'receive' ? <ReceiveSheet purchase={req.purchase} onDone={onClose} /> : null}
          {req.kind === 'materialUse' ? <MaterialUseSheet materialId={req.materialId} mode={req.mode} onDone={onClose} /> : null}
          {req.kind === 'material' ? <MaterialSheet material={req.material} onDone={onClose} /> : null}
          {req.kind === 'materialPhoto' ? <MaterialPhotoSheet material={req.material} onDone={onClose} /> : null}
          {req.kind === 'recipe' ? <RecipeSheet recipe={req.recipe} productId={req.productId} onDone={onClose} /> : null}
          {req.kind === 'prodUse' ? <ProdUseSheet use={req.use} onDone={onClose} /> : null}
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: colors.overlay },
  sheet: {
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    paddingHorizontal: 20,
    paddingTop: 10,
    maxHeight: '92%',
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  handle: { alignSelf: 'center', width: 42, height: 5, borderRadius: 4, backgroundColor: colors.borderStrong, marginBottom: 14 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  close: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: colors.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { gap: 14, paddingTop: 16, paddingBottom: 8 },
});
