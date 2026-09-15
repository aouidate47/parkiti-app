// ─────────────────────────────────────────────
//  QR Scan Screen 
//  Used by the guard
// ─────────────────────────────────────────────

import React, { useState, useEffect, useRef } from "react";
import {
  View, Text, StyleSheet, FlatList, TextInput,
  TouchableOpacity, KeyboardAvoidingView, Platform, ActivityIndicator,
} from "react-native";
import {
  collection, addDoc, onSnapshot, query,
  orderBy, serverTimestamp, doc, getDoc,
} from "firebase/firestore";
import { db, auth } from "../config/firebase";
import { COLORS, SHADOW } from "../config/theme";