import React, {useEffect,useRef,useState} from 'react';
import {View,Text,TouchableOpacity,Alert,StyleSheet,ActivityIndicator} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {sendEmailVerification,signOut,reload} from 'firebase/auth';
import {auth} from '../config/firebase';
import {useTheme} from '../config/theme';
export default function VerifyEmailScreen({onVerified}) {
  const theme=useTheme(), sent=useRef(false), lastSent=useRef(0), busy=useRef(false);
  const [loading,setLoading]=useState(false),[message,setMessage]=useState('');
  const send = async () => {
    if (busy.current) return;
    if (Date.now()-lastSent.current<60000) {setMessage('Patientez une minute avant de renvoyer le lien.');return;}
    busy.current=true;setLoading(true);
    try {await sendEmailVerification(auth.currentUser);lastSent.current=Date.now();setMessage('Lien envoyé. Consultez votre boîte email et vos courriers indésirables.');}
    catch {setMessage('Email non envoyé. Vérifiez votre connexion et réessayez dans quelques instants.');}
    finally {busy.current=false;setLoading(false);}
  };
  useEffect(()=>{if(!sent.current){sent.current=true;void send();}},[]);
  const check = async () => {
    if(busy.current)return;busy.current=true;setLoading(true);
    try {
      const user=auth.currentUser;
      await reload(user);
      const token=await user.getIdTokenResult(true);
      if(token.claims.email_verified===true) onVerified();
      else setMessage('Ouvrez le lien reçu par email, puis revenez ici.');
    } catch {Alert.alert('Vérification','Impossible de vérifier. Réessayez.');}
    finally {busy.current=false;setLoading(false);}
  };
  return <SafeAreaView style={[styles.page,{backgroundColor:theme.bg}]}><View style={styles.content}>
    <Text style={[styles.title,{color:theme.text}]}>Vérifiez votre email</Text>
    <Text style={[styles.text,{color:theme.textMuted}]}>{auth.currentUser?.email}</Text>
    <Text style={[styles.text,{color:theme.textMuted}]}>Votre compte est créé. Confirmez votre adresse avant de continuer.</Text>
    <Text style={[styles.text,{color:theme.text}]}>{message}</Text>
    {loading && <ActivityIndicator color={theme.brandAccent}/>}
    <TouchableOpacity style={[styles.button,{backgroundColor:theme.brandAccent}]} onPress={check} disabled={loading}><Text style={styles.buttonText}>J’ai vérifié mon email</Text></TouchableOpacity>
    <TouchableOpacity style={styles.button} onPress={send} disabled={loading}><Text style={{color:theme.text}}>Renvoyer le lien</Text></TouchableOpacity>
    <TouchableOpacity style={styles.button} onPress={()=>signOut(auth).catch(()=>Alert.alert('Erreur','Réessayez.'))} disabled={loading}><Text style={{color:theme.textMuted}}>Retour à la connexion</Text></TouchableOpacity>
  </View></SafeAreaView>;
}
const styles=StyleSheet.create({page:{flex:1},content:{flex:1,justifyContent:'center',padding:28,gap:16},title:{fontSize:28,fontWeight:'800'},text:{fontSize:15,lineHeight:23},button:{padding:17,borderRadius:14,alignItems:'center'},buttonText:{color:'#0D1117',fontWeight:'800'}});
