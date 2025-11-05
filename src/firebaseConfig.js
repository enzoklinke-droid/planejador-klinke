// Importar as funções necessárias
import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";

// Configuração do Firebase
const firebaseConfig = {
  apiKey: "AIzaSyDhCf_mj8auinSZa6ff6Eo2VN7ALdUSApc",
  authDomain: "klinke-producao.firebaseapp.com",
  projectId: "klinke-producao",
  storageBucket: "klinke-producao.appspot.com",
  messagingSenderId: "212815543599",
  appId: "1:212815543599:web:f929d4fa31f4343a2735da",
  measurementId: "G-FFH8PDTJ6B"
};

// Inicializar o Firebase
const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
