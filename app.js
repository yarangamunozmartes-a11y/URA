// CONFIGURACIÓN DEL SERVIDOR
const URL_SERVIDOR = "https://script.google.com/macros/s/AKfycbwewUITN8LsJ-AgUuVWX9-b5MpF2fIYWUVEIzX1blNuafq_SwxIdHI_6Zn3huG4Vmd9Mg/exec";

// VARIABLES DE ESTADO
let saldoActual = 0;
let saldoBase = 0;
let totalGastado = 0;
let ahorroProtegido = 0;
let listaGastos = [];
let metaActiva = null;
let miGrafico;

// ==========================================
// 1. SINCRONIZACIÓN CON LA NUBE
// ==========================================

// Carga datos automáticamente al abrir la aplicación
window.onload = async function() {
    try {
        const respuesta = await fetch(URL_SERVIDOR);
        const datosNube = await respuesta.json();
        
        // Cargar Saldo
        if (datosNube.saldo && datosNube.saldo[0] > 0) {
            saldoActual = parseFloat(datosNube.saldo[0]);
            saldoBase = saldoActual; 
            document.getElementById('total-ingresos').innerText = `S/ ${saldoActual.toFixed(2)}`;
        }

        // Cargar Meta
        if (datosNube.meta && datosNube.meta[0] !== "") {
            metaActiva = {
                nombre: datosNube.meta[0],
                costo: parseFloat(datosNube.meta[1]),
                diasTotales: parseInt(datosNube.meta[2]),
                ahorroDiario: parseFloat(datosNube.meta[3])
            };
            ahorroProtegido = parseFloat(datosNube.meta[4]) || 0;
            
            mostrarMetaUI();
            generarCalendario(metaActiva.diasTotales);
        }

        // Cargar Historial de Gastos para el gráfico
        if (datosNube.gastos && datosNube.gastos.length > 1) {
            const filas = datosNube.gastos.slice(1); // Ignorar encabezado
            listaGastos = filas.map(f => ({
                desc: f[1],
                monto: parseFloat(f[2]),
                tipo: f[3]
            }));
            totalGastado = listaGastos.reduce((acc, g) => acc + g.monto, 0);
            actualizarGrafico();
        }
        
        actualizarInterfaz();
    } catch (error) {
        console.error("Error al cargar datos iniciales:", error);
    }
};

// Función universal para guardar cualquier cambio
async function guardarEnNube(datos) {
    try {
        await fetch(URL_SERVIDOR, {
            method: 'POST',
            mode: 'no-cors', // Importante para Google Apps Script
            body: JSON.stringify(datos)
        });
    } catch (error) {
        console.error("Error al guardar:", error);
    }
}

// ==========================================
// 2. GESTIÓN DE SALDO
// ==========================================
function establecerSaldoInicial() {
    const input = document.getElementById('input-saldo-inicial');
    const valor = parseFloat(input.value);

    if (isNaN(valor) || valor <= 0) {
        alert("Por favor, ingresa un saldo inicial válido.");
        return;
    }

    saldoBase = valor;
    saldoActual = valor;
    
    if (metaActiva) {
        aplicarDescuentoInicialMeta();
    }

    // Guardar en la nube
    guardarEnNube({ tipo_registro: 'saldo', saldo: saldoActual });

    input.value = "";
    actualizarInterfaz();
    document.getElementById('total-ingresos').innerText = `S/ ${saldoBase.toFixed(2)}`;
}

// ==========================================
// 3. GESTIÓN DE METAS
// ==========================================
function establecerMeta() {
    const nombre = document.getElementById('nombre-meta').value;
    const costo = parseFloat(document.getElementById('costo-meta').value);
    const cantidad = parseInt(document.getElementById('plazo-valor').value);
    const factor = parseInt(document.getElementById('unidad-tiempo').value);

    if (!nombre || isNaN(costo) || isNaN(cantidad) || cantidad <= 0) {
        alert("Completa los datos de la meta correctamente.");
        return;
    }

    let diasTotales = (factor === 7) ? cantidad * 7 : (factor === 30) ? cantidad * 30 : cantidad * 365;
    const ahorroDiario = costo / diasTotales;

    metaActiva = { nombre, costo, factor, ahorroDiario, diasTotales };

    aplicarDescuentoInicialMeta();

    // Guardar en la nube
    guardarEnNube({ 
        tipo_registro: 'meta', 
        nombre: metaActiva.nombre, 
        costo: metaActiva.costo, 
        dias: metaActiva.diasTotales,
        ahorroDiario: metaActiva.ahorroDiario,
        ahorroProtegido: ahorroProtegido
    });

    document.getElementById('nombre-meta').value = "";
    document.getElementById('costo-meta').value = "";
    document.getElementById('plazo-valor').value = "";

    mostrarMetaUI();
    generarCalendario(diasTotales);
    actualizarInterfaz();
}

function aplicarDescuentoInicialMeta() {
    if (saldoActual >= metaActiva.ahorroDiario) {
        saldoActual -= metaActiva.ahorroDiario;
        ahorroProtegido = metaActiva.ahorroDiario;
        document.getElementById('consejo-amiga').innerText = `¡Día 1 de ahorro asegurado!`;
    }
}

function generarCalendario(dias) {
    const contenedor = document.getElementById('calendario-seguimiento');
    contenedor.innerHTML = "";
    
    for (let i = 1; i <= dias; i++) {
        const div = document.createElement('div');
        div.className = "dia-box";
        div.innerText = i;
        
        // Reconstrucción visual: si el ahorro acumulado cubre este día
        if (ahorroProtegido >= (i * metaActiva.ahorroDiario)) {
            div.classList.add('cumplido');
            div.innerHTML = i + " ✓";
        }

        div.onclick = async function() {
            if (!this.classList.contains('cumplido')) {
                if (saldoActual >= metaActiva.ahorroDiario) {
                    saldoActual -= metaActiva.ahorroDiario;
                    ahorroProtegido += metaActiva.ahorroDiario;
                    this.classList.add('cumplido');
                    this.innerHTML = i + " ✓";
                    
                    // Actualizar ambos en la nube
                    actualizarInterfaz();
                    await guardarEnNube({ tipo_registro: 'saldo', saldo: saldoActual });
                    await guardarEnNube({ 
                        tipo_registro: 'meta', 
                        nombre: metaActiva.nombre, 
                        costo: metaActiva.costo, 
                        dias: metaActiva.diasTotales,
                        ahorroDiario: metaActiva.ahorroDiario,
                        ahorroProtegido: ahorroProtegido
                    });
                } else {
                    alert("Saldo insuficiente para proteger este día.");
                }
            }
        };
        contenedor.appendChild(div);
    }
}

function mostrarMetaUI() {
    document.getElementById('meta-input-container').style.display = 'none';
    document.getElementById('meta-display').style.display = 'block';
    document.getElementById('meta-titulo').innerText = metaActiva.nombre;
    document.getElementById('ahorro-dia').innerText = metaActiva.ahorroDiario.toFixed(2);
}

function eliminarMeta() {
    if (confirm("¿Eliminar meta? El ahorro volverá al saldo disponible.")) {
        saldoActual += ahorroProtegido;
        ahorroProtegido = 0;
        metaActiva = null;
        
        // Limpiar en la nube
        guardarEnNube({ tipo_registro: 'meta', nombre: "", costo: 0, dias: 0, ahorroDiario: 0, ahorroProtegido: 0 });
        guardarEnNube({ tipo_registro: 'saldo', saldo: saldoActual });

        document.getElementById('meta-display').style.display = 'none';
        document.getElementById('meta-input-container').style.display = 'block';
        actualizarInterfaz();
    }
}

// ==========================================
// 4. GESTIÓN DE GASTOS
// ==========================================
function registrarGasto() {
    const desc = document.getElementById('desc-gasto').value;
    const monto = parseFloat(document.getElementById('monto-gasto').value);
    const tipo = document.getElementById('tipo-gasto').value;

    if (!desc || isNaN(monto) || monto <= 0 || monto > saldoActual) {
        alert("Verifica el monto o saldo insuficiente.");
        return;
    }

    saldoActual -= monto;
    totalGastado += monto;
    listaGastos.push({ desc, monto, tipo });

    // Guardar en la nube
    guardarEnNube({ tipo_registro: 'gasto', desc, monto, tipo });
    guardarEnNube({ tipo_registro: 'saldo', saldo: saldoActual });

    document.getElementById('desc-gasto').value = "";
    document.getElementById('monto-gasto').value = "";

    actualizarInterfaz();
    actualizarGrafico();
}

function actualizarInterfaz() {
    document.getElementById('saldo-display').innerText = saldoActual.toFixed(2);
    document.getElementById('total-gastos').innerText = `S/ ${totalGastado.toFixed(2)}`;
    document.getElementById('total-ahorro-meta').innerText = `S/ ${ahorroProtegido.toFixed(2)}`;
}

function actualizarGrafico() {
    const ctx = document.getElementById('graficoGastos').getContext('2d');
    const fijos = listaGastos.filter(g => g.tipo === 'fijo').reduce((s, g) => s + g.monto, 0);
    const innecesarios = listaGastos.filter(g => g.tipo === 'innecesario').reduce((s, g) => s + g.monto, 0);

    if (miGrafico) miGrafico.destroy();
    miGrafico = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: ['Necesarios', 'Caprichos'],
            datasets: [{
                data: [fijos, innecesarios],
                backgroundColor: ['#16a34a', '#ef4444'],
                borderWidth: 0
            }]
        },
        options: { plugins: { legend: { position: 'bottom' } }, cutout: '70%' }
    });
}