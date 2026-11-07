import React, {useEffect, useState} from 'react';
import {View,
  Text,TextInput,TouchableOpacity,ScrollView,KeyboardAvoidingView,
  Platform,StyleSheet,Alert,ActivityIndicator,AppState
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {Ionicons} from '@expo/vector-icons';
import {doc,onSnapshot} from 'firebase/firestore';
import {auth,db} from '../config/firebase';
import {useTheme} from '../config/theme';
import WalletCard from '../components/WalletCard';
import TopUpModal from '../components/TopUpModal';
import {useWalletDisplay} from '../services/walletDisplay';
// DEMO-ONLY
import {isDemoMode} from '../demo/isDemoMode';
import {DemoTopUpSheet, subscribeDemoProfile} from '../demo/demoWallet';
// END DEMO-ONLY

export default function WalletScreen({navigation}) {
  const theme = useTheme(), uid = auth.currentUser?.uid;
  const {display,save} = useWalletDisplay(uid);
  const [lastFour,setLastFour] = useState(''), [expiry,setExpiry] = useState('');
  const [cardNumber,setCardNumber] = useState('');
  const [cvv,setCvv] = useState('');
  useEffect(() => {
    const clearSensitive = () => { setCardNumber(''); setCvv(''); };
    const unsubscribe = navigation.addListener('blur', clearSensitive);
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') clearSensitive();
    });
    return () => { unsubscribe(); subscription.remove(); };
  }, [navigation]);
  const [amount,setAmount] = useState(''), [checkout,setCheckout] = useState(false);
  const [profile,setProfile] = useState(null), [error,setError] = useState(false), [saving,setSaving] = useState(false);
  useEffect(()=>{setLastFour(display.lastFour);setExpiry(display.expiry);},[display]);
  useEffect(()=>{
    if (!uid) {setError(true);return;}
    // DEMO-ONLY
    if (isDemoMode()) {
      setError(false);
      return subscribeDemoProfile(uid, data=>setProfile(data), ()=>setError(true));
    }
    // END DEMO-ONLY
    return onSnapshot(doc(db,'users',uid), snap=>setProfile(snap.data() || {}),()=>setError(true));
  },[uid]);
  const inputStyle = [styles.input,{backgroundColor:theme.surface,color:theme.text,borderColor:theme.border}];
  const persist = async () => {
    if (cardNumber && cardNumber.length !== 16 || expiry && !/^(0[1-9]|1[0-2])\/\d{2}$/.test(expiry)) {
      Alert.alert('Carte','Indiquez les 16 chiffres et une date MM/AA valide.');return;
    }
    setSaving(true);
    try {await save({lastFour:cardNumber ? cardNumber.slice(-4) : lastFour,expiry});setCardNumber('');setCvv('');Alert.alert('Carte','Aperçu enregistré sur cet appareil.');}
    catch {Alert.alert('Erreur','Impossible de sauvegarder. Réessayez.');}
    finally {setSaving(false);}
  };
  return <SafeAreaView style={{flex:1,backgroundColor:theme.bg}}>
    <View style={styles.header}>
      <TouchableOpacity onPress={()=>navigation.goBack()} accessibilityLabel="Retour" style={styles.back}><Ionicons name="arrow-back" size={24} color={theme.text}/></TouchableOpacity>
      <Text style={[styles.title,{color:theme.text}]}>Walletcard</Text>
      <Ionicons name="wallet-outline" size={24} color={theme.text}/>
    </View>
    {error || profile && profile.role !== 'driver' ? <Text style={[styles.note,{color:theme.text}]}>Portefeuille réservé aux conducteurs. Vérifiez votre connexion.</Text> : !profile ? <ActivityIndicator color="#9DC41A"/> :
    <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <WalletCard balance={Number(profile.walletBalance || 0)} display={{lastFour,expiry}} draftNumber={cardNumber} preview/>
        <Text style={[styles.section,{color:theme.text}]}>Personnaliser ma carte</Text>
        <Text style={[styles.note,{color:theme.textMuted}]}>L’aperçu change pendant la saisie. Il ne constitue pas une carte enregistrée pour le paiement.</Text>
        <Text style={[styles.label,{color:theme.text}]}>Numéro de carte · 16 chiffres</Text>
        <TextInput accessibilityLabel="Numéro de carte, 16 chiffres" style={inputStyle} value={cardNumber.replace(/(.{4})(?=.)/g,'$1 ')} onChangeText={v=>setCardNumber(v.replace(/\D/g,'').slice(0,16))} keyboardType="number-pad" maxLength={19} placeholder="" autoComplete="off" autoCorrect={false}/>
        <View style={{flexDirection:'row',gap:12}}>
          <View style={{flex:1,gap:8}}>
            <Text style={[styles.label,{color:theme.text}]}>Date d’expiration</Text>
            <TextInput accessibilityLabel="Date d’expiration" style={inputStyle} value={expiry} onChangeText={v=>{const n=v.replace(/\D/g,'').slice(0,4);setExpiry(n.length>2?n.slice(0,2)+'/'+n.slice(2):n);}} keyboardType="number-pad" placeholder="MM/AA" placeholderTextColor={theme.textMuted} maxLength={5}/>
          </View>
          <View style={{flex:1,gap:8}}>
            <Text style={[styles.label,{color:theme.text}]}>CVV</Text>
            <TextInput accessibilityLabel="CVV" style={inputStyle} value={cvv} onChangeText={v=>setCvv(v.replace(/\D/g,'').slice(0,4))} keyboardType="number-pad" maxLength={4} secureTextEntry autoComplete="off" autoCorrect={false} placeholder="•••" placeholderTextColor={theme.textMuted}/>
          </View>
        </View>
        <Text style={[styles.note,{color:theme.textMuted}]}>CVV temporaire pour cette saisie : jamais enregistré ni envoyé depuis cet aperçu.</Text>
        <TouchableOpacity style={[styles.save,{borderColor:theme.border}]} onPress={persist} disabled={saving}><Text style={{color:theme.text,fontWeight:'700'}}>{saving?'Enregistrement…':'Enregistrer l’aperçu'}</Text></TouchableOpacity>
        <Text style={[styles.section,{color:theme.text}]}>Recharger le portefeuille</Text>
        <View style={styles.presets}>{[50,100,200].map(n=><TouchableOpacity key={n} onPress={()=>setAmount(String(n))} style={[styles.preset,{backgroundColor:amount===String(n)?'#C5F135':theme.surface}]}><Text style={{color:amount===String(n)?'#172005':theme.text,fontWeight:'700'}}>{n} DH</Text></TouchableOpacity>)}</View>
        <Text style={[styles.label,{color:theme.text}]}>Montant en DH</Text>
        <TextInput accessibilityLabel="Montant en DH" style={inputStyle} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor={theme.textMuted}/>
        <Text style={[styles.note,{color:theme.textMuted}]}>Le numéro complet s’affiche seulement pendant la création. Seuls les 4 derniers chiffres sont conservés. Pour payer, saisissez votre carte et le CVV sur la page sécurisée CMI.</Text>
        <Text style={[styles.note,{color:theme.textMuted}]}>La recharge réelle reste indisponible tant que le paiement CMI n’est pas activé. Aucun montant n’est ajouté sans confirmation du serveur.</Text>
        {/* DEMO-ONLY */}
        {isDemoMode() && <Text style={[styles.note,{color:'#9DC41A'}]}>Mode démo : recharge fictive sans CMI, stockée sur cet appareil.</Text>}
        {/* END DEMO-ONLY */}
        <TouchableOpacity style={styles.pay} onPress={()=>{
          const normalized=amount.trim().replace(',','.');
          const value=Number(normalized);
          if(!/^\d+(\.\d{1,2})?$/.test(normalized)||!Number.isFinite(value)||value<1||value>10000){Alert.alert('Montant','Saisissez entre 1 et 10 000 DH, avec au maximum 2 décimales.');return;}
          setCvv('');setCardNumber('');setAmount(String(value));setCheckout(true);
        }}><Ionicons name="lock-closed-outline" size={18} color="#172005"/>
          {/* DEMO-ONLY */}
          <Text style={styles.payText}>{isDemoMode() ? 'Recharge de test' : 'Continuer vers CMI'}</Text>
          {/* END DEMO-ONLY */}
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>}
    {/* DEMO-ONLY */}
    {checkout && isDemoMode() && <DemoTopUpSheet visible uid={uid} initialAmount={amount} onClose={()=>setCheckout(false)} onSuccess={()=>Alert.alert('Portefeuille','Recharge de test ajoutée.')}/>}
    {/* END DEMO-ONLY */}
    {/* DEMO-ONLY */}
    {checkout && !isDemoMode() && <TopUpModal visible initialAmount={amount} onClose={()=>setCheckout(false)} onSuccess={()=>Alert.alert('Portefeuille','Recharge confirmée.')}/>}
    {/* END DEMO-ONLY */}
  </SafeAreaView>;
}
const styles=StyleSheet.create({header:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',padding:20},back:{padding:8},title:{fontSize:22,fontWeight:'800'},content:{padding:22,paddingBottom:40,gap:12},balanceRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingVertical:14},balance:{fontSize:25,fontWeight:'800'},section:{fontSize:20,fontWeight:'800',marginTop:14},note:{fontSize:13,lineHeight:20},label:{fontSize:13,fontWeight:'600',marginTop:4},input:{borderWidth:1,borderRadius:16,padding:16,fontSize:18,minHeight:54},save:{borderWidth:1,borderRadius:16,padding:16,alignItems:'center'},presets:{flexDirection:'row',gap:10},preset:{flex:1,padding:15,borderRadius:14,alignItems:'center'},pay:{flexDirection:'row',gap:10,justifyContent:'center',alignItems:'center',backgroundColor:'#C5F135',padding:19,borderRadius:18,marginTop:8},payText:{fontWeight:'800',fontSize:16,color:'#172005'}});
