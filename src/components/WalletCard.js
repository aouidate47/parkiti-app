import React from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme } from '../config/theme';
import { useT } from '../config/i18n';
export default function WalletCard({balance = 0, display = {}, onPress, preview = false, draftNumber = ''}) {
  const theme = useTheme(), t = useT();
  const visibleNumber = preview && draftNumber
    ? draftNumber.replace(/\D/g, '').slice(0,16).replace(/(.{4})(?=.)/g, '$1 ')
    : display.lastFour ? `••••  ••••  ••••  ${display.lastFour}` : '';
  const filled = Boolean(visibleNumber || display.expiry);
  return <View>
    <TouchableOpacity disabled={!onPress} onPress={onPress} activeOpacity={0.9} accessibilityRole="button" accessibilityLabel="WalletScreen" style={styles.card}>
      <View style={styles.logos}>
        <Image source={require('../../logo/walletlogo.webp')} style={styles.brand} resizeMode="contain" />
        <Image source={require('../../logo/cmi.webp')} style={styles.cmi} resizeMode="contain" />
      </View>
      {(filled || preview) && <View style={styles.balanceRow}>
        <Text style={styles.balanceLabel}>{t.balanceLabel}</Text>
        <Text style={styles.balance}>{Number(balance).toFixed(2)} DH</Text>
      </View>}
      {filled && <View style={styles.details}>
        {visibleNumber ? <Text style={styles.number} numberOfLines={1} adjustsFontSizeToFit>{visibleNumber}</Text> : null}
        <View style={styles.row}>
          <Text style={styles.expiry}>{display.expiry || ''}</Text>
        </View>
      </View>}
    </TouchableOpacity>
    {onPress && <TouchableOpacity onPress={onPress} style={styles.hintButton}><Text style={[styles.hint,{color:theme.textMuted}]}>{t.walletHint}</Text></TouchableOpacity>}
  </View>;
}
const styles = StyleSheet.create({
  card:{backgroundColor:'#C5F135',borderRadius:24,padding:22,minHeight:204,shadowColor:'#9DC41A',shadowOpacity:0.22,shadowRadius:20,shadowOffset:{width:0,height:10},elevation:6},
  logos:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},
  brand:{width:200,height:40},cmi:{width:62,height:60},details:{gap:18},
  balanceRow:{alignItems:'flex-end',marginTop:12,marginBottom:14},
  number:{fontSize:19,fontWeight:'700',letterSpacing:1.5,color:'#172005'},row:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},
  expiry:{fontSize:14,fontWeight:'600',color:'#354414'},balance:{fontSize:23,fontWeight:'800',color:'#172005'},
  balanceLabel:{fontSize:10,fontWeight:'600',color:'#354414',marginBottom:3},
  hintButton:{paddingVertical:12},hint:{fontSize:11,textAlign:'center'},
});
