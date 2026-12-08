import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useSync } from '../store/sync';
import { useTema } from '../store/tema';

export default function MovimientosCapitalScreen() {
  const { conectado } = useSync();
  const { colores } = useTema();

  return (
    <View style={styles.contenedor}>
      <View style={styles.tarjeta}>
        <Text style={styles.tarjetaTitulo}>Movimientos de capital</Text>
        <Text style={styles.tarjetaSub}>
          Registros de entradas y salidas de capital
        </Text>
      </View>
      <View style={styles.infoVacia}>
        {conectado === false ? (
          <Text style={styles.textoInfo}>Modo sin conexión</Text>
        ) : (
          <Text style={styles.textoInfo}>No hay movimientos registrados</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    flex: 1,
    backgroundColor: '#F5F5F5',
    padding: 20,
  },
  tarjeta: {
    backgroundColor: 'white',
    padding: 20,
    borderRadius: 8,
    marginBottom: 20,
    alignItems: 'center',
  },
  tarjetaTitulo: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 8,
    textAlign: 'center',
  },
  tarjetaSub: {
    fontSize: 14,
    color: '#666',
    marginBottom: 20,
    textAlign: 'center',
  },
  infoVacia: {
    padding: 40,
    alignItems: 'center',
    justifyContent: 'center',
    textAlign: 'center',
  },
  textoInfo: {
    marginTop: 20,
    color: '#666',
    fontSize: 14,
    textAlign: 'center',
  },
});