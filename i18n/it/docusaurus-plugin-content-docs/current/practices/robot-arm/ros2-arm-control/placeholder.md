---
title: "Controllo di bracci robotici con ROS 2: guida pratica"
sidebar_position: 5
displayed_sidebar: practicesRobotArmSidebar
description: "Filiera ingegneristica completa per il controllo di bracci robotici reali con ROS 2 Jazzy: architettura a doppio canale MoveIt 2 + MoveIt Servo, ciclo di vita SystemInterface di ros2_control e regole real-time, URDF/SRDF e matrice ACM, parametrizzazione temporale TOTG e Ruckig, diagnostica di jitter con PREEMPT_RT e SocketCAN, limiti di sicurezza su tre livelli e messa in tensione progressiva."
---

# Controllo di bracci robotici con ROS 2: guida pratica

Nei progetti reali su bracci robotici, la posa obiettivo, il percorso o il blocco d'azioni (Action Chunk) prodotti dall'algoritmo devono attraversare la filiera standardizzata composta da **ROS 2 + `ros2_control` + MoveIt 2** per pilotare in modo sicuro e riproducibile un simulatore o gli attuatori del robot fisico. Rispetto agli esempi introduttivi centrati sulla singola pianificazione, questo manuale si concentra sui **passaggi ingegneristici chiave dalla simulazione all'hardware reale**: architettura a doppio canale, ciclo di vita dell'interfaccia hardware e regole per il thread real-time, template di configurazione principali, audit dell'autocollisione, smoothing del jerk (strappo), diagnostica del jitter di bus e kernel real-time, nonché lista di controllo per la messa in tensione progressiva in sicurezza.

:::note[Dichiarazione sul perimetro di verifica]
Questo capitolo è redatto sulla base della semantica ufficiale di ROS 2 Jazzy, `ros2_control` e MoveIt 2, insieme ai moduli didattici e alle guide ingegneristiche presenti nel repository ([Lezione 10: Basi di MoveIt 2](/docs/foundations/robotics-and-ros2/moveit2_basics) (attualmente in cinese), [Comunicazione CAN e MCU](/docs/foundations/communication/can-mcu) (attualmente in cinese), [Guida ingegneristica al deployment Sim2Real](/docs/practices/quadruped/sim2real-guide/placeholder)). **Tutti gli snippet C++ / YAML / Python di questo capitolo sono template ingegneristici e non sono stati compilati né eseguiti su questa macchina collegando un braccio robotico reale, un adattatore USB-CAN o un kernel real-time `PREEMPT_RT`; tutti i campi relativi a prestazioni misurate e jitter sono lasciati vuoti (`____`) e non contengono alcun dato sperimentale fabbricato.**
:::

## 1. Architettura di controllo a doppio canale e separazione delle responsabilità \{#architecture}

Nell'ingegneria pratica, un braccio robotico deve soddisfare contemporaneamente due categorie di requisiti: da un lato la **pianificazione discreta punto-punto con evitamento globale degli ostacoli** (ad esempio l'avvicinamento alla presa o lo spostamento attorno ad attrezzature di fissaggio), dall'altro il **controllo continuo in streaming a bassa latenza** (come teleoperazione, visual servoing o comandi incrementali ad alta frequenza generati da una politica). È quindi consigliabile adottare in parallelo un **canale di pianificazione MoveIt 2 + canale di streaming real-time MoveIt Servo**, facendoli convergere allo strato inferiore in `ros2_control`:

```mermaid
flowchart LR
    subgraph HighLevel["Compiti e decisioni di alto livello"]
        T1["Pianificatore di compiti / Pose target discrete VLA"]
        T2["Teleoperazione / Visual servoing / Comandi incrementali continui"]
    end

    subgraph Planning["Canale di pianificazione · MoveIt 2"]
        MG["move_group<br/>IK · OMPL · Controllo collisioni · response_adapters"]
    end

    subgraph Streaming["Canale streaming real-time · MoveIt Servo"]
        SV["servo_node<br/>IK differenziale · Decelerazione singolarità · Collisioni online"]
    end

    subgraph Control["Strato real-time ros2_control"]
        CM["Controller Manager<br/>read → update → write"]
        JTC["JointTrajectoryController"]
        FCC["ForwardCommandController"]
        CM --- JTC
        CM --- FCC
    end

    HW["Plugin Hardware Interface<br/>SystemInterface (Ponte sim / CAN / EtherCAT)"]
    ARM["Braccio robotico reale / Simulatore<br/>Encoder · Sensori di coppia · E-Stop / Freno"]

    T1 --> MG
    MG -->|"FollowJointTrajectory Action"| JTC
    T2 -->|"Twist / JointJog Topic"| SV
    SV -->|"JointTrajectory Topic"| JTC
    SV -.->|"Opzionale Float64MultiArray"| FCC
    JTC -->|"Command Interfaces"| HW
    FCC -.->|"In commutazione esclusiva"| HW
    HW --> ARM
    ARM -->|"State Interfaces"| HW
    HW -->|"/joint_states & /tf"| MG
    HW -->|"/joint_states & /tf"| SV
```

:::tip[Commutazione tra due canali ed esclusività delle risorse]
Le `command_interface` di uno stesso gruppo di giunti possono essere rivendicate in esclusiva da **un solo** controllore attivo alla volta. In pratica è possibile commutare tra `JointTrajectoryController` e `ForwardCommandController` tramite il servizio `switch_controllers` del `controller_manager`, oppure far confluire entrambi i canali verso il medesimo `JointTrajectoryController` arbitrando in modo rigoroso a monte la sorgente dei comandi, così da evitare che due flussi di comandi si contendano i motori simultaneamente.
:::

| Livello e componente | Responsabilità principale | Ingressi / Uscite tipici | Requisito real-time |
| :--- | :--- | :--- | :--- |
| **URDF + `robot_state_publisher`** | Descrive link, limiti articolari, inerzie e albero cinematico | `/joint_states` → `/tf`, `/tf_static`, `robot_description` | Non real-time (temporizzazione soft) |
| **SRDF + MoveIt 2 (`move_group`)** | Definisce gruppi di pianificazione, effettore finale, ACM e pose nominali; esegue IK, pianificazione globale, evitamento ostacoli e parametrizzazione temporale | Posa obiettivo / vincoli articolari → Action `FollowJointTrajectory` | Non real-time (centinaia di ms fino a secondi) |
| **MoveIt Servo (`servo_node`)** | IK differenziale tramite Jacobiano, decelerazione vicino a singolarità e margini limite, monitoraggio collisioni in background | `delta_twist_cmds` / `delta_joint_cmds` → Comandi articolari ad alta frequenza | Soft real-time (tipicamente `30–100 Hz`) |
| **`ros2_control` Controller Manager** | Gestisce il ciclo di vita di hardware e controllori, schedulando il ciclo chiuso periodico | Action di traiettoria o Topic in streaming → scrittura sul buffer comandi hardware | Quasi-hard / hard real-time (tipicamente `100–1000 Hz`) |
| **Plugin `Hardware Interface`** | Astrae in modo uniforme le interfacce di posizione/velocità/coppia, mascherando le differenze tra ponte di simulazione e bus fisico | Array in memoria di stato/comando ↔ SocketCAN / EtherCAT / seriale / simulazione | Strettamente allineato al periodo di controllo |
| **Bus di campo e firmware driver** | Anello di corrente / FOC, campionamento encoder, saturazione rigida e watchdog locale di disconnessione | Frame di bus ↔ correnti di fase del motore e feedback di stato | Hard real-time (anello interno driver tipicamente nell'ordine dei `kHz`) |

---

## 2. Anello chiuso real-time `ros2_control` e ciclo di vita dell'interfaccia hardware \{#ros2-control-lifecycle}

### 2.1 Ciclo `read → update → write` e ciclo di vita di `SystemInterface` \{#system-interface-lifecycle}

Il `Controller Manager` di `ros2_control` esegue in sequenza seriale tre fasi a ogni periodo di controllo:

1. **`read(time, period)`**: legge dal driver hardware o dal simulatore le posizioni, velocità e coppie articolari più recenti e le scrive nei buffer di stato;
2. **`update(time, period)`**: invoca in ordine tutti i controllori nello stato `Active`, aggiornando i buffer dei comandi obiettivo a partire dalla traiettoria di riferimento o dai comandi in streaming;
3. **`write(time, period)`**: invia all'hardware o al simulatore i comandi obiettivo dopo il clamping di sicurezza e la verifica di validità.

Per un braccio robotico a più gradi di libertà (DoF), si eredita di norma `hardware_interface::SystemInterface` per implementare il plugin hardware dell'intero sistema (comprendente tutti i giunti e gli eventuali sensori). Le transizioni di stato del ciclo di vita seguono le specifiche di `rclcpp_lifecycle`:

```mermaid
stateDiagram-v2
    [*] --> Unconfigured: on_init(HardwareInfo)
    Unconfigured --> Inactive: on_configure()
    Inactive --> Active: on_activate()
    Active --> Inactive: on_deactivate()
    Inactive --> Unconfigured: on_cleanup()
    Unconfigured --> Finalized: on_shutdown()
    Inactive --> Finalized: on_shutdown()
    Active --> Finalized: on_shutdown()
    Unconfigured --> Unconfigured: ripristino on_error()
    Inactive --> Unconfigured: ripristino on_error()
    Active --> Unconfigured: ripristino on_error()
```

- **`on_init()`**: analizza i parametri `HardwareInfo` passati dal blocco `<ros2_control>` dell'URDF, verifica numero di giunti e nomi delle interfacce, **pre-alloca tutta la memoria dei contenitori** e inizializza `hw_states_` e `hw_commands_` a `quiet_NaN()`;
- **`on_configure()`**: apre il dispositivo di bus (come il socket SocketCAN o la porta seriale) e legge identificativi e parametri firmware dei driver, **senza alimentare né abilitare i motori**;
- **`on_activate()`**: legge prima le posizioni reali correnti dagli encoder, poi esegue l'**inizializzazione senza strappi (attivazione senza strappi / Bumpless Transfer)** ponendo `hw_commands_[i] = hw_states_[i]`, e solo dopo abilita i servoazionamenti, impedendo scatti improvvisi verso lo zero all'avvio;
- **`on_deactivate()`**: invia il comando di arresto sicuro o disabilitazione, restituendo il controllo al freno meccanico / stato di sicurezza hardware;
- **`on_cleanup()` / `on_shutdown()` / `on_error()`**: rilascia gli handle di comunicazione e garantisce il mantenimento dello stato di arresto sicuro o disalimentazione.

Di seguito è riportato uno scheletro C++ minimale allineato alle firme di **ROS 2 Jazzy** e alle regole di esportazione `pluginlib` (**codice template, privo di implementazione reale di protocollo di bus**):

```cpp
// include/my_arm_hardware/my_arm_system.hpp (ROS 2 Jazzy engineering template)
#include <cmath>
#include <limits>
#include <vector>

#include "hardware_interface/handle.hpp"
#include "hardware_interface/hardware_info.hpp"
#include "hardware_interface/system_interface.hpp"
#include "hardware_interface/types/hardware_interface_return_values.hpp"
#include "hardware_interface/types/hardware_interface_type_values.hpp"
#include "rclcpp/rclcpp.hpp"
#include "rclcpp_lifecycle/state.hpp"

namespace my_arm_hardware
{
class MyArmSystem : public hardware_interface::SystemInterface
{
public:
  hardware_interface::CallbackReturn on_init(
    const hardware_interface::HardwareInfo & info) override
  {
    if (hardware_interface::SystemInterface::on_init(info) != CallbackReturn::SUCCESS) {
      return CallbackReturn::ERROR;
    }
    const size_t n = info_.joints.size();
    const double nan = std::numeric_limits<double>::quiet_NaN();
    hw_pos_states_.assign(n, nan);
    hw_vel_states_.assign(n, nan);
    hw_pos_commands_.assign(n, nan);
    return CallbackReturn::SUCCESS;
  }

  hardware_interface::CallbackReturn on_configure(
    const rclcpp_lifecycle::State & /*previous_state*/) override
  {
    // Non-RT: open CAN/serial/EtherCAT handle and pre-allocate TX/RX buffers here.
    return CallbackReturn::SUCCESS;
  }

  std::vector<hardware_interface::StateInterface> export_state_interfaces() override
  {
    std::vector<hardware_interface::StateInterface> interfaces;
    interfaces.reserve(info_.joints.size() * 2);
    for (size_t i = 0; i < info_.joints.size(); ++i) {
      interfaces.emplace_back(info_.joints[i].name, hardware_interface::HW_IF_POSITION, &hw_pos_states_[i]);
      interfaces.emplace_back(info_.joints[i].name, hardware_interface::HW_IF_VELOCITY, &hw_vel_states_[i]);
    }
    return interfaces;
  }

  std::vector<hardware_interface::CommandInterface> export_command_interfaces() override
  {
    std::vector<hardware_interface::CommandInterface> interfaces;
    interfaces.reserve(info_.joints.size());
    for (size_t i = 0; i < info_.joints.size(); ++i) {
      interfaces.emplace_back(info_.joints[i].name, hardware_interface::HW_IF_POSITION, &hw_pos_commands_[i]);
    }
    return interfaces;
  }

  hardware_interface::CallbackReturn on_activate(
    const rclcpp_lifecycle::State & /*previous_state*/) override
  {
    // Read latest encoder positions before enabling drives, then copy state -> command
    // to guarantee bumpless transfer instead of jumping to 0.0.
    // read_encoder_states_once();
    for (size_t i = 0; i < info_.joints.size(); ++i) {
      if (!std::isfinite(hw_pos_states_[i])) {
        return CallbackReturn::ERROR;  // Refuse to enable with invalid encoder reading.
      }
      hw_pos_commands_[i] = hw_pos_states_[i];
    }
    return CallbackReturn::SUCCESS;
  }

  hardware_interface::CallbackReturn on_deactivate(
    const rclcpp_lifecycle::State & /*previous_state*/) override
  {
    // Disable drives or switch safely after ensuring mechanical holding brake is engaged.
    return CallbackReturn::SUCCESS;
  }

  hardware_interface::return_type read(
    const rclcpp::Time & /*time*/, const rclcpp::Duration & /*period*/) override
  {
    // RT loop: copy latest decoded encoder states into hw_pos_states_ / hw_vel_states_.
    return hardware_interface::return_type::OK;
  }

  hardware_interface::return_type write(
    const rclcpp::Time & /*time*/, const rclcpp::Duration & /*period*/) override
  {
    // RT loop: guard NaN/Inf and clamp to soft limits before writing to non-blocking TX queue.
    for (size_t i = 0; i < info_.joints.size(); ++i) {
      if (!std::isfinite(hw_pos_commands_[i])) {
        continue;
      }
      // clamp(hw_pos_commands_[i], soft_min_[i], soft_max_[i]);
    }
    return hardware_interface::return_type::OK;
  }

private:
  std::vector<double> hw_pos_states_;
  std::vector<double> hw_vel_states_;
  std::vector<double> hw_pos_commands_;
};
}  // namespace my_arm_hardware

// In the .cpp file (outside namespace):
// #include "pluginlib/class_list_macros.hpp"
// PLUGINLIB_EXPORT_CLASS(my_arm_hardware::MyArmSystem, hardware_interface::SystemInterface)
```

Occorre inoltre dichiarare `base_class_type="hardware_interface::SystemInterface"` nel file XML descrittore del plugin ed esportarlo in `CMakeLists.txt` tramite `pluginlib_export_plugin_description_file(hardware_interface my_arm_hardware.xml)`.

:::caution[Quattro regole inderogabili per il thread di controllo real-time]
`read()`, `update()` e `write()` vengono eseguiti nel thread periodico di controllo del `Controller Manager` e devono rispettare rigorosamente i seguenti vincoli:

1. **Vietata l'allocazione dinamica su heap**: sono vietati `new`, `malloc` o `push_back` che provochino riallocazione di `std::vector` — tutti i buffer devono essere pre-allocati in `on_init()` / `on_configure()`;
2. **Vietati I/O bloccanti e contesa su lock**: sono vietati `sleep`, letture bloccanti su seriale/rete o mutex suscettibili di inversione di priorità — tra la comunicazione ROS non real-time e il thread real-time vanno usate code lock-free oppure `realtime_tools::RealtimeBuffer`;
3. **Vietati logging pesanti e formattazione di stringhe**: un normale `RCLCPP_INFO` in un ciclo ad alta frequenza può innescare allocazioni e blocchi su disco/pipe — le informazioni diagnostiche vanno scritte in un ring buffer lock-free e pubblicate da un thread separato non real-time;
4. **Vietati cicli non limitati ed eccezioni non catturate**: ogni invocazione deve avere un limite superiore prevedibile del tempo di esecuzione; eccezioni o comandi `NaN` vanno scartati in sicurezza impostando lo stato di guasto, evitando di bloccare l'intero periodo di controllo.
:::

### 2.2 Scelta del controllore: `JointTrajectoryController` vs `ForwardCommandController` vs `MoveIt Servo` \{#controller-comparison}

| Criterio | `JointTrajectoryController` | `ForwardCommandController` | `MoveIt Servo` (nodo di livello superiore) |
| :--- | :--- | :--- | :--- |
| **Tipo / Plugin** | `joint_trajectory_controller/JointTrajectoryController` | `forward_command_controller/ForwardCommandController` | Nodo autonomo `servo_node` (non è un plugin `ros2_control`) |
| **Interfaccia d'ingresso** | Action `FollowJointTrajectory` o Topic `joint_trajectory` | Topic `std_msgs/Float64MultiArray` | Topic `delta_twist_cmds` / `delta_joint_cmds` |
| **Interpolazione e smoothing interni** | Supporta interpolazione spline, verifica dello scostamento iniziale, tolleranze di obiettivo/traiettoria e rilevamento di arresto | **Nessuna interpolazione, nessun vincolo sul jerk**; inoltra direttamente gli ultimi scalari ricevuti | IK differenziale tramite Jacobiano, filtro di smoothing, decelerazione su singolarità e margini dai limiti articolari |
| **Scenari tipici** | Esecuzione di traiettorie pianificate con MoveIt 2, script predefiniti, riproduzione di blocchi d'azione con timestamp | Anelli esterni personalizzati MPC / RL / impedenza connessi direttamente a posizione/velocità/coppia | Teleoperazione con gamepad/SpaceMouse, inseguimento real-time in visual servoing |
| **Timeout e semantica di arresto** | Supporta `cmd_timeout` (predefinito `0.0`, disabilitato) e su Jazzy rifiuta per impostazione predefinita velocità finale non nulla | Dipende dal plugin hardware sottostante o da un watchdog esterno per gestire l'interruzione del flusso | Integra `incoming_command_timeout` (predefinito `0.1 s`), arrestando/azzerando automaticamente l'invio allo scadere |
| **Principali rischi ingegneristici** | Senza parametrizzazione temporale o con `goal_time` troppo stretto provoca frequenti Abort | Se a monte arriva un gradino colpisce direttamente i motori; **vietato collegarlo all'hardware reale senza limitazione di pendenza/ampiezza** | Richiede la manutenzione separata della frequenza di controllo collisioni in background (`collision_check_rate`) e della latenza d'ingresso |

---

## 3. Configurazione ingegneristica di base e template del client Action \{#config-files}

### 3.1 Dichiarazione dell'interfaccia hardware `<ros2_control>` nell'URDF \{#urdf-ros2-control}

Nella fase di simulazione e smoke test iniziale si utilizza `mock_components/GenericSystem`; al passaggio sul robot reale occorre sostituirlo con il nome del proprio plugin `SystemInterface` personalizzato, assicurandosi che i limiti software non superino l'escursione meccanica sicura dell'hardware fisico (qui è mostrata la dichiarazione completa per `joint_1`; i restanti `joint_2`–`joint_6` vanno ripetuti secondo i parametri reali):

```xml
<ros2_control name="ArmHardware" type="system">
  <hardware>
    <!-- Stage 1 smoke test: mock_components/GenericSystem; replace with real plugin for hardware -->
    <plugin>mock_components/GenericSystem</plugin>
    <!-- Example custom param passed to HardwareInfo::hardware_parameters -->
    <!-- <param name="can_interface">arm_can0</param> -->
  </hardware>
  <joint name="joint_1">
    <command_interface name="position">
      <param name="min">-3.00</param>
      <param name="max">3.00</param>
    </command_interface>
    <state_interface name="position">
      <!-- For mock/simulation only; real hardware must read actual encoder values in on_activate() -->
      <param name="initial_value">0.0</param>
    </state_interface>
    <state_interface name="velocity"/>
  </joint>
  <!-- Repeat for joint_2 ... joint_6 using datasheet limits shrunk by safety margin -->
</ros2_control>
```

### 3.2 `ros2_controllers.yaml` (incluse le modifiche ai valori predefiniti in ROS 2 Jazzy) \{#ros2-controllers-yaml}

:::warning[Due insidie frequenti su Jazzy]
1. **`allow_nonzero_velocity_at_trajectory_end`**: in Humble il valore predefinito era `true`, ma a partire da **ROS 2 Jazzy** è cambiato in **`false`**. Se il vettore velocità dell'ultimo punto della traiettoria contiene valori diversi da zero, il controllore rifiuta immediatamente il goal segnalando *"Velocity of last trajectory point of joint ... is not zero"*. Impostarlo esplicitamente a `true` solo quando è davvero necessario un raccordo continuo o in streaming.
2. **Mantenere un solo file `*_controllers.yaml`**: in accordo con [Lezione 10: Basi di MoveIt 2](/docs/foundations/robotics-and-ros2/moveit2_basics) (attualmente in cinese), nella directory `config/` del pacchetto di configurazione MoveIt **può esistere un unico file `*_controllers.yaml`**, altrimenti all'avvio può comparire l'errore `Unable to guess which parameter file to load`.
:::

```yaml
controller_manager:
  ros__parameters:
    update_rate: 100  # Hz (tune to match bus budget and hardware capability)

    joint_state_broadcaster:
      type: joint_state_broadcaster/JointStateBroadcaster

    arm_controller:
      type: joint_trajectory_controller/JointTrajectoryController

    # Optional streaming controller (do NOT activate simultaneously with arm_controller on same joints)
    # forward_position_controller:
    #   type: forward_command_controller/ForwardCommandController

arm_controller:
  ros__parameters:
    joints:
      - joint_1
      - joint_2
      - joint_3
      - joint_4
      - joint_5
      - joint_6
    command_interfaces:
      - position
    state_interfaces:
      - position
      - velocity
    allow_partial_joints_goal: false
    # Jazzy default is false; reject nonzero final velocity unless blending/streaming explicitly needs it
    allow_nonzero_velocity_at_trajectory_end: false
    # Stale-command timeout after trajectory end (0.0 disables).
    # If enabled (> 0.0), it MUST be strictly greater than constraints.goal_time, or it is ignored with a warning.
    cmd_timeout: 0.0
    constraints:
      goal_time: 0.5                    # Grace window (s) around final trajectory timestamp
      stopped_velocity_tolerance: 0.01  # rad/s threshold to consider joints stopped
      joint_1: { goal: 0.02, trajectory: 0.10 }
      joint_2: { goal: 0.02, trajectory: 0.10 }
      joint_3: { goal: 0.02, trajectory: 0.10 }
      joint_4: { goal: 0.02, trajectory: 0.10 }
      joint_5: { goal: 0.02, trajectory: 0.10 }
      joint_6: { goal: 0.02, trajectory: 0.10 }

# forward_position_controller:
#   ros__parameters:
#     joints: [joint_1, joint_2, joint_3, joint_4, joint_5, joint_6]
#     interface_name: position
```

### 3.3 Scheletro dei parametri `MoveIt Servo` (Jazzy) \{#servo-config}

In **ROS 2 Jazzy**, `moveit_servo` ha sostituito il vecchio parametro scalare `joint_limit_margin` con il parametro array **`joint_limit_margins`** (di lunghezza `1`, oppure esattamente pari al numero di gradi di libertà del gruppo di pianificazione, altrimenti la validazione all'avvio termina il nodo). Di seguito è riportato uno scheletro minimo di riferimento (assicurarsi che il namespace dei parametri corrisponda al nome di `servo_node` nel file launch):

```yaml
servo_node:
  ros__parameters:
    move_group_name: "arm"
    planning_frame: "base_link"
    ee_frame_name: "tool0"

    # Incoming teleop / servoing commands
    command_in_type: "unitless"   # "unitless" ([-1, 1] scaled below) or "speed_units" (m/s, rad/s)
    scale:
      linear: 0.25                # m/s when command_in_type == "unitless"
      rotational: 0.50            # rad/s when command_in_type == "unitless"
      joint: 0.10                 # rad/s scale for joint jog commands
    incoming_command_timeout: 0.1 # Discard commands older than 100 ms

    # Outgoing commands
    publish_period: 0.01          # 100 Hz nominal loop period (s)
    command_out_type: "trajectory_msgs/JointTrajectory"  # Or "std_msgs/Float64MultiArray"
    command_out_topic: "/arm_controller/joint_trajectory"

    # Safety margins & online collision checks
    # Jazzy uses a double_array: length 1 (uniform) or exact DoF count
    joint_limit_margins: [0.1, 0.1, 0.1, 0.1, 0.1, 0.1]
    lower_singularity_threshold: 17.0
    hard_stop_singularity_threshold: 30.0
    check_collisions: true
    collision_check_rate: 10.0    # Hz (runs on a separate background check loop)
```

### 3.4 Template del client Action Python `FollowJointTrajectory` \{#action-client}

Quando occorre inviare direttamente traiettorie con timestamp a `/arm_controller/follow_joint_trajectory` senza passare da MoveIt 2 (ad esempio per eseguire blocchi d'azione di una politica dopo uno smoother), è possibile utilizzare il seguente template `rclpy`. **Attenzione**: l'invio diretto di un singolo punto non effettua alcun controllo delle collisioni; durante il debug sull'hardware reale bisogna partire da spostamenti piccoli e lenti vicino alla posa attuale e garantire velocità nulla al punto finale (coerentemente con `allow_nonzero_velocity_at_trajectory_end: false`):

```python
import rclpy
from rclpy.action import ActionClient
from rclpy.node import Node
from builtin_interfaces.msg import Duration
from control_msgs.action import FollowJointTrajectory
from trajectory_msgs.msg import JointTrajectoryPoint


class ArmTrajectoryClient(Node):
    def __init__(self) -> None:
        super().__init__("arm_trajectory_client")
        self._client = ActionClient(
            self,
            FollowJointTrajectory,
            "/arm_controller/follow_joint_trajectory",
        )

    def send_goal(self, positions: list[float], duration_sec: float = 3.0) -> bool:
        if not self._client.wait_for_server(timeout_sec=5.0):
            self.get_logger().error("FollowJointTrajectory server unavailable.")
            return False

        goal = FollowJointTrajectory.Goal()
        goal.trajectory.joint_names = [
            "joint_1", "joint_2", "joint_3", "joint_4", "joint_5", "joint_6"
        ]

        # Single-waypoint illustrative goal; use MoveIt 2 or a jerk-limited sampler for real moves
        pt = JointTrajectoryPoint()
        pt.positions = positions
        pt.velocities = [0.0] * len(goal.trajectory.joint_names)
        sec = int(duration_sec)
        nsec = int((duration_sec - sec) * 1e9)
        pt.time_from_start = Duration(sec=sec, nanosec=nsec)
        goal.trajectory.points = [pt]

        future = self._client.send_goal_async(goal)
        rclpy.spin_until_future_complete(self, future)
        goal_handle = future.result()
        if goal_handle is None or not goal_handle.accepted:
            self.get_logger().error("Trajectory goal rejected.")
            return False

        result_future = goal_handle.get_result_async()
        rclpy.spin_until_future_complete(self, result_future)
        result = result_future.result()
        if result is None:
            self.get_logger().error("No trajectory result received.")
            return False
        self.get_logger().info(f"Execution finished with error_code={result.result.error_code}")
        return result.result.error_code == FollowJointTrajectory.Result.SUCCESSFUL
```

---

## 4. URDF, SRDF e matrice delle collisioni consentite (ACM) \{#urdf-srdf-acm}

### 4.1 Principi di semplificazione geometrica tra `<visual>` e `<collision>` \{#collision-geometry}

Partendo dalla [Lezione 9: Modellazione di robot in URDF](/docs/foundations/robotics-and-ros2/urdf_and_rsp) (attualmente in cinese), nel passaggio alla pianificazione su hardware reale è indispensabile separare il modello visivo da quello di collisione:

- **`<visual>`**: può usare mesh CAD dettagliate (STL/DAE), destinate unicamente alla resa visiva in RViz2;
- **`<collision>`**: privilegiare **primitive geometriche semplici (`box` / `cylinder` / `sphere`) o inviluppi convessi conservativi a basso numero di facce**, includendo nell'inviluppo anche guaine dei cavi sporgenti, staffe della camera al polso e raccordi pneumatici rapidi (leggermente sovradimensionati rispetto all'hardware reale come margine di sicurezza). Il costo computazionale del rilevamento delle collisioni cresce rapidamente con il numero di triangoli, e mesh non convesse con cavità rallentano il pianificatore oltre a rischiare mancate collisioni sui bordi sottili.

### 4.2 Gruppi di pianificazione SRDF, catene cinematiche e insidie verificate di Setup Assistant su Jazzy \{#srdf-groups-chains}

L'SRDF definisce la semantica di pianificazione (gruppi `group`, catene cinematiche `chain`, pose nominali `group_state` e coppie di disabilitazione dell'autocollisione `disable_collisions`). Quando si genera il pacchetto di configurazione con **MoveIt Setup Assistant (ROS 2 Jazzy)**, occorre verificare contestualmente le 6 insidie ricorrenti già accertate nella [Lezione 10: Basi di MoveIt 2](/docs/foundations/robotics-and-ros2/moveit2_basics) (attualmente in cinese):

1. **Aggiungere sia `Joints` sia `Chain` al gruppo di pianificazione**: quando l'effettore finale è collegato tramite un giunto `fixed`, inserire la sola `Chain` genera l'errore `Group 'arm' must have at least one valid joint`;
2. **Saltare il passaggio `End Effectors` su un braccio singolo privo di gruppo pinza separato**: compilarlo per errore produce `Group 'arm' cannot be its own parent`;
3. **Campo email obbligatorio in `Author Information`**: lasciarlo vuoto fa fallire la compilazione di `package.xml` con `Maintainers must have an email address`;
4. **Usare un percorso assoluto in `Configuration Package Save Path`**: evitare `~` o variabili d'ambiente non espanse;
5. **Aumentare il timeout in `kinematics.yaml`**: il timeout KDL predefinito di `0.005 s` è troppo breve; conviene portarlo a `0.1 s`;
6. **Correggere manualmente tipi e limiti di accelerazione in `joint_limits.yaml`**: Jazzy Setup Assistant genera spesso limiti di velocità interi e omette i limiti di accelerazione, causando all'avvio gli errori `expected [double] got [integer]` e `No acceleration limit was defined`.

### 4.3 Quattro motivi di disabilitazione nell'ACM e rischi di sovra-disabilitazione \{#acm-reasons}

Il file `.srdf` generato automaticamente da MoveIt Setup Assistant contiene voci della matrice delle collisioni consentite (ACM) come le seguenti:

```xml
<disable_collisions link1="base_link" link2="shoulder_link" reason="Adjacent"/>
<disable_collisions link1="link_a" link2="link_b" reason="Default"/>
<disable_collisions link1="link_c" link2="link_d" reason="Never"/>
<disable_collisions link1="link_e" link2="link_f" reason="Always"/>
```

| Valore dell'attributo `reason` | Criterio di generazione | Punti di audit ingegneristico e rischi |
| :--- | :--- | :--- |
| **`Adjacent`** | Due link sono collegati direttamente dallo stesso giunto (relazione padre-figlio) | È il caso più giustificato, poiché in corrispondenza dello snodo c'è normalmente contatto; occorre comunque verificare eventuali interferenze con staffe lungo l'intera corsa |
| **`Default`** | I due link risultano già in contatto o sovrapposti nella posa di zero / riferimento predefinita | **Attenzione agli errori di modellazione**: talvolta deriva da un'estrinseca di montaggio errata o da un segno di zero invertito; non va mantenuto ciecamente |
| **`Never`** | In un numero finito di pose campionate casualmente **non è stata osservata** alcuna collisione tra i due link | **Non è una dimostrazione matematica**! Dopo l'aggiunta di una nuova pinza, camera al polso, flangia utensile o ampliamento dei limiti articolari, bisogna rigenerare il campionamento e ispezionare manualmente |
| **`Always`** | Nella maggioranza delle pose campionate casualmente (es. soglia tipica `>95%`) i due link restano sovrapposti | Indica di solito che due parti non adiacenti sono avvolte strutturalmente o che i volumi CAD di collisione sono troppo gonfi; occorre verificare che non mascheri urti reali tra aste separabili |

:::warning[Conseguenze tipiche della sovra-disabilitazione nell'ACM]
Ogni voce `disable_collisions` superflua crea un punto cieco nel pianificatore: **se dopo aver montato un nuovo utensile all'effettore finale o modificato una staffa della camera si riutilizza il vecchio `.srdf`, MoveIt 2 considererà inesistente il nuovo hardware generando traiettorie che compenetrano o urtano il braccio**. Prima di passare al robot reale, ispezionare manualmente in RViz2 ogni voce non marcata come `Adjacent`.
:::

---

## 5. Parametrizzazione temporale della traiettoria e smoothing del jerk \{#time-parameterization}

### 5.1 Vincoli su velocità/accelerazione/jerk e intuizione del polinomio quintico \{#jerk-constraints}

I pianificatori a campionamento come OMPL producono soltanto un **percorso geometrico** (una sequenza di punti discreti nello spazio dei giunti $\{q_k\}$), privo di timestamp, velocità e accelerazioni. Come illustrato in [Inseguimento di traiettoria](/docs/foundations/controllers/trajectory-tracking), se il controllore riceve solo punti di posizione senza un profilo temporale e di velocità regolare, è costretto a «inseguire rigidamente i punti», innescando vibrazioni o sovracorrenti.

Per proteggere riduttori, struttura meccanica e carico utile all'estremità, una traiettoria valida deve soddisfare simultaneamente i vincoli su velocità, accelerazione e **jerk (strappo, derivata temporale dell'accelerazione)**:

$$
\begin{equation}\label{eq:ros2-arm-kinematic-limits}
\left|\dot{q}_j(t)\right| \le v_{j,\max}, \qquad
\left|\ddot{q}_j(t)\right| \le a_{j,\max}, \qquad
\left|\dddot{q}_j(t)\right| \le j_{j,\max}, \qquad
\forall j \in \{1,\dots,n\}
\end{equation}
$$

dove $n$ indica i gradi di libertà (DoF) del gruppo di pianificazione; per giunti rotazionali, $\dot{q}_j$, $\ddot{q}_j$ e $\dddot{q}_j$ rappresentano rispettivamente la velocità angolare (`rad/s`), l'accelerazione angolare (`rad/s²`) e il jerk angolare (`rad/s³`); per giunti prismatici corrispondono alle grandezze lineari (`m/s`, `m/s²`, `m/s³`); $v_{j,\max}$, $a_{j,\max}$ e $j_{j,\max}$ sono i limiti superiori ingegneristici consentiti per quel giunto. Nella dinamica dei corpi rigidi, un salto discontinuo di accelerazione corrisponde direttamente a un gradino di coppia motrice, che eccita le risonanze elastiche di riduttori armonici e bracci provocando lo slittamento dell'oggetto afferrato.

L'intuizione classica per ottenere un'accelerazione continua è l'**interpolazione polinomiale di quinto grado (quintica)**. Sia $T = t_f - t_0$ la durata di un singolo segmento di moto e $\tau = (t - t_0)/T \in [0, 1]$ il tempo normalizzato; imponendo posizioni iniziale e finale $q_0, q_f$ con velocità e accelerazioni nulle agli estremi ($\dot{q}(0)=\dot{q}(1)=0$, $\ddot{q}(0)=\ddot{q}(1)=0$), l'unico polinomio quintico che soddisfa tutte e 6 le condizioni al contorno è:

$$
\begin{equation}\label{eq:ros2-arm-quintic}
q(\tau) = q_0 + (q_f - q_0)\left(10\tau^3 - 15\tau^4 + 6\tau^5\right), \qquad \tau = \frac{t - t_0}{T} \in [0, 1]
\end{equation}
$$

Rispetto a un polinomio cubico, l'equazione $\eqref{eq:ros2-arm-quintic}$ elimina le discontinuità di accelerazione agli estremi (sia la derivata prima sia la derivata seconda si annullano in $\tau=0,1$, e la derivata terza rimane limitata ovunque), rendendo più morbide sia la partenza sia la frenata. Sui percorsi complessi con molti waypoint, la pratica industriale combina la **parametrizzazione temporale tempo-ottimale (TOTG)** con lo **smoothing limitato in jerk (Ruckig)** per conciliare rapidità e fluidità.

### 5.2 TOTG vs Ruckig e ordine dei `response_adapters` in MoveIt 2 Jazzy \{#totg-vs-ruckig}

| Criterio di confronto | TOTG (`AddTimeOptimalParameterization`) | Ruckig (`AddRuckigTrajectorySmoothing`) |
| :--- | :--- | :--- |
| **Vincoli applicati (rif. eq. $\eqref{eq:ros2-arm-kinematic-limits}$)** | Velocità $v_{j,\max}$, accelerazione $a_{j,\max}$ | Velocità $v_{j,\max}$, accelerazione $a_{j,\max}$, **jerk $j_{j,\max}$** |
| **Continuità dell'accelerazione** | L'accelerazione presenta gradini a tratti (jerk teorico infinito) | **Accelerazione continua e jerk limitato**, riducendo nettamente gli urti in avvio, arresto e ai cambi di direzione |
| **Parametri richiesti** | `has_velocity_limits`, `has_acceleration_limits` | Richiede inoltre `has_jerk_limits` e `max_jerk` |
| **Ruolo nella pipeline** | Genera un profilo temporale di base tempo-ottimale sul percorso geometrico | Esegue un secondo passaggio di smoothing sul jerk sulla traiettoria già parametrizzata nel tempo |
| **Controllo collisioni successivo** | Approssima il percorso originale entro la tolleranza di path | Lo smoothing può alterare leggermente l'inviluppo della traiettoria: **mantenere `ValidateSolution` a valle** |

Nella pipeline di pianificazione riorganizzata di MoveIt 2 su **ROS 2 Jazzy**, la parametrizzazione temporale e lo smoothing appartengono a **`response_adapters`** (con namespace dei plugin `default_planning_response_adapters/...`; non mescolare con il vecchio `default_planner_request_adapters/...` di Humble). Quando si abilitano entrambi, **occorre eseguire prima `AddTimeOptimalParameterization`, poi `AddRuckigTrajectorySmoothing`, e infine `ValidateSolution` per ricontrollare collisioni e limiti**:

```yaml
# config/ompl_planning.yaml (ROS 2 Jazzy planning pipeline excerpt)
ompl:
  planning_plugin: ompl_interface/OMPLPlanner
  request_adapters:
    - default_planning_request_adapters/ResolveConstraintFrames
    - default_planning_request_adapters/ValidateWorkspaceBounds
    - default_planning_request_adapters/CheckStartStateBounds
    - default_planning_request_adapters/CheckStartStateCollision
  response_adapters:
    - default_planning_response_adapters/AddTimeOptimalParameterization
    - default_planning_response_adapters/AddRuckigTrajectorySmoothing
    - default_planning_response_adapters/ValidateSolution
    - default_planning_response_adapters/DisplayMotionPath
```

Template corrispondente di `config/joint_limits.yaml` (prestare attenzione a scrivere tutti i valori numerici come **letterali in virgola mobile**; l'esempio seguente ha scopo puramente sintattico: sull'hardware reale assumere come tetto i dati di targa di motori/struttura moltiplicati per un coefficiente di derating):

```yaml
# config/joint_limits.yaml (illustrative floating-point template; derate per datasheet)
joint_limits:
  joint_1:
    has_velocity_limits: true
    max_velocity: 1.0          # rad/s (double, not integer!)
    has_acceleration_limits: true
    max_acceleration: 2.0      # rad/s^2
    has_jerk_limits: true
    max_jerk: 10.0             # rad/s^3 (required for Ruckig; omitting falls back to a very large default)
```

---

## 6. Prestazioni real-time, SocketCAN e diagnostica del jitter \{#rt-can-jitter}

### 6.1 Bilancio di latenza del ciclo di controllo e stima del carico sul bus \{#latency-budget}

Per un anello chiuso del braccio robotico di periodo $T_{\text{cycle}} = 1 / f_c$ (ad esempio $10\text{ ms}$ a $100\text{ Hz}$ o $2\text{ ms}$ a $500\text{ Hz}$), la durata di ciascuna fase e il margine di sicurezza devono soddisfare:

$$
\begin{equation}\label{eq:ros2-arm-cycle-budget}
T_{\text{cycle}} \ge T_{\text{wake}} + T_{\text{read}} + T_{\text{update}} + T_{\text{write}} + T_{\text{bus}} + T_{\text{margin}}
\end{equation}
$$

dove $T_{\text{wake}}$ rappresenta il jitter di risveglio dello scheduler del sistema operativo, $T_{\text{read}}$, $T_{\text{update}}$ e $T_{\text{write}}$ sono i tempi delle tre fasi di `ros2_control`, $T_{\text{bus}}$ è la latenza di trasmissione sul bus fisico più la risposta dei driver e $T_{\text{margin}}$ è il margine di sicurezza contro picchi di carico improvvisi (per uno schema generale di strumentazione della latenza end-to-end multipiattaforma si veda [Guida ingegneristica al deployment Sim2Real §4](/docs/practices/quadruped/sim2real-guide/placeholder#obs-frame-latency)).

La banda del bus va calcolata in anticipo. Riprendendo la formula di stima per CAN classico 2.0A (`1 Mbps`, circa `130 bit` per singolo frame inclusi i bit di stuffing) da [Comunicazione CAN e MCU](/docs/foundations/communication/can-mcu#bus-comparison) (attualmente in cinese): se su un singolo bus sono collegati `3` giunti con un ciclo domanda-risposta per giunto (`2` frame) alla frequenza di controllo di `500 Hz`, il carico di bus risulta **`39%`** (ancora al di sotto del limite ingegneristico raccomandato del `50%–60%`). Se invece si collegano tutti i `6` assi del braccio su **un unico** bus CAN classico a `1 Mbps` alla stessa frequenza di `500 Hz`, secondo la medesima stima il carico sale a circa il **`78%`**, rischiando perdite di frame e jitter in caso di arbitraggio e ritrasmissioni — in tal caso occorre suddividere i giunti su più bus CAN indipendenti, passare a **CAN-FD** oppure adottare **EtherCAT**.

### 6.2 Diagnostica con `PREEMPT_RT`, `SCHED_FIFO` e `cyclictest` \{#preempt-rt-cyclictest}

La necessità di adottare `PREEMPT_RT` dipende da **chi chiude l'anello veloce**: se il calcolatore host invia soltanto setpoint di posizione o traiettoria a `30–100 Hz` mentre le schede driver eseguono localmente gli anelli di posizione/corrente nell'ordine dei `kHz`, un kernel Ubuntu standard con tuning leggero è spesso sufficiente; se invece l'host chiude direttamente un anello di coppia o impedenza a `500–1000 Hz`, sono di norma richiesti un **kernel real-time `PREEMPT_RT`**, la politica di scheduling `SCHED_FIFO`, il blocco delle pagine in memoria tramite `mlockall()` e l'isolamento con affinità su core CPU dedicati.

Comandi standard per verificare l'ambiente real-time e il jitter di risveglio di base (dalla suite ufficiale Linux `rt-tests`):

```bash
# 1. Check whether the running kernel exposes PREEMPT_RT
uname -v
cat /sys/kernel/realtime  # prints 1 on a PREEMPT_RT kernel

# 2. Check current shell real-time scheduling limit (requires /etc/security/limits.conf setup)
ulimit -r

# 3. Measure timer wakeup latency (run under realistic CPU/GPU load, stop with Ctrl+C)
# -t: one thread per CPU core | -p99: SCHED_FIFO priority 99 | -m: mlockall | -i200: 200 us interval
sudo cyclictest -t -p99 -m -i200
```

È opportuno registrare i dati misurati nella tabella seguente (**da compilare esclusivamente in laboratorio su hardware reale; è vietato inserire stime al posto delle misure**):

| Grandezza misurata | Condizione di carico | Criterio di riferimento | Avg misurato | Max misurato | Note / Anomalie |
| :--- | :--- | :--- | :---: | :---: | :--- |
| Latenza di risveglio `cyclictest` (µs) | A vuoto / Pieno carico concorrente | Max molto inferiore a $T_{\text{margin}}$ nell'eq. $\eqref{eq:ros2-arm-cycle-budget}$ | `____` | `____` | `____` |
| Durata `read + update + write` (µs) | `update_rate = ____ Hz` | Max stabilmente inferiore a $T_{\text{cycle}}$ con margine residuo | `____` | `____` | `____` |
| Frame di errore CAN / pacchetti persi | Esecuzione continua per `____ min` | `dropped = 0`, `bus-off = 0` | `____` | `____` | `____` |

### 6.3 Lista di verifica fisica e driver per SocketCAN \{#socketcan-checklist}

I dettagli di configurazione del livello fisico e i comandi di cattura pacchetti sono riportati in [Comunicazione CAN e MCU §4–5](/docs/foundations/communication/can-mcu#troubleshooting) (attualmente in cinese); verificare voce per voce prima della messa in servizio sul robot reale:

| Voce di controllo | Configurazione consigliata / Comando di verifica | Sintomo tipico di guasto |
| :--- | :--- | :--- |
| **Profondità coda di trasmissione** | `sudo ip link set can0 txqueuelen 1000` | Il valore predefinito Linux è solo `10` frame; invii simultanei a più giunti provocano scarti silenziosi |
| **Ripristino automatico BUS-OFF** | `sudo ip link set can0 type can bitrate 1000000 restart-ms 100` | Un disturbo transitorio che innesca `BUS-OFF` lascia l'interfaccia bloccata finché non viene riavviata a mano |
| **Latenza di aggregazione USB-seriale** | Impostare `latency_timer` a `1` (`/sys/bus/usb-serial/devices/ttyUSB0/latency_timer`) | Il buffer di aggregazione predefinito di `16 ms` sui chip FTDI introduce jitter periodico a gradini |
| **Deriva dei nomi dispositivo** | Usare regole `udev` vincolate a `ATTRS{serial}` per assegnare alias fissi (es. `/dev/arm_left`) | Dopo riavvio o riconnessione `can0`/`can1` o `ttyUSB0`/`ttyUSB1` si scambiano di posto |
| **Resistenza di terminazione** | A macchina spenta misurare tra `CAN_H` e `CAN_L`: deve risultare **`60 Ω`** (due `120 Ω` in parallelo alle estremità) | Terminazioni mancanti o errate generano raffiche di frame d'errore e `BUS-OFF` |
| **Cablaggio e messa a terra** | Doppino schermato lontano dai cavi di potenza trifase, massa segnale a stella, eventuale isolamento magnetico/galvanico | Un giunto singolo funziona, ma sotto sforzo simultaneo di più giunti la comunicazione cade casualmente |

---

## 7. Limiti di sicurezza su tre livelli e messa in tensione progressiva \{#hardware-safety-checklist}

### 7.1 Difesa in profondità sui limiti di sicurezza a tre livelli \{#three-layer-limits}

Non affidare mai la sicurezza a un singolo parametro software. Un sistema robotico standard deve predisporre tre barriere indipendenti (**pianificazione → controllo/driver → elettrico/meccanico**):

| Livello di difesa | Meccanismo di protezione principale | Collocazione tipica | Che cosa previene / Che cosa non può prevenire |
| :--- | :--- | :--- | :--- |
| **Livello 1: Pianificazione** | Derating di velocità/accelerazione/jerk, `joint_limit_margins` di Servo, pareti virtuali di sicurezza nella Planning Scene (aree vietate per tavolo/staffe/camera) | `joint_limits.yaml`, `servo_parameters.yaml`, SRDF / Scene | Previene in anticipo singolarità, autocollisioni e velocità pianificate eccessive; **non protegge da crash del controllore o anomalie di bus** |
| **Livello 2: Controllo e driver** | Limiti software di posizione in `<ros2_control>`, `constraints`/`cmd_timeout` del controllore, controllo `std::isfinite()` e rate-clamp in C++ `write()`, watchdog su MCU e limiti di corrente/coppia/sovratemperatura | URDF, `ros2_controllers.yaml`, C++ `write()`, firmware driver | Intercetta valori `NaN`, gradini anomali e interruzione dei comandi dall'host; **non protegge da guasti all'alimentazione principale o cedimento del freno** |
| **Livello 3: Elettrico e meccanico** | Pulsante fisico di arresto di emergenza (E-Stop), circuito cablato **STO (Safe Torque Off)**, fusibili di sovracorrente, finecorsa meccanici rigidi con paracolpi, **freno meccanico di stazionamento in assenza di tensione** | Circuito hardware di sicurezza e moduli giunto indipendenti da Linux/ROS | Ultimo presidio fisico; va verificato in modo autonomo prima di avviare il software |

### 7.2 E-Stop fisico, STO e avvertenza contro la caduta di carichi pesanti \{#estop-brake-warning}

:::danger[Il rilascio in solo smorzamento non può sostituire il freno meccanico!]
I quadrupedi quasi-direct-drive leggeri o i bracci da tavolo ultraleggeri utilizzano spesso, dopo un timeout di comunicazione, un rilascio controllato in solo smorzamento software ($K_p=0, K_d=d_{\text{safe}}$) per appoggiarsi lentamente (vedi [Comunicazione CAN e MCU §2](/docs/foundations/communication/can-mcu#layered-architecture) (attualmente in cinese)). Tuttavia, per **bracci robotici a carico medio-elevato o giunti di beccheggio/sollevamento soggetti a coppia gravitazionale continua**:

- Quando l'E-Stop interrompe l'alimentazione o attiva **STO**, il ponte di potenza del motore perde immediatamente la capacità di erogare coppia e **lo smorzamento puramente software diventa del tutto inefficace in assenza di alimentazione o in stato STO**;
- In mancanza di un **freno elettromagnetico fail-safe a molla normalmente chiuso in assenza di tensione (Fail-safe Mechanical Brake)**, il braccio e il carico/pinza all'estremità precipitano sotto l'azione della gravità, con grave rischio di schiacciamento per le persone o rottura della meccanica;
- Prima di eseguire qualsiasi prova di arresto di emergenza, sgomberare l'intero inviluppo di sbraccio e la zona di caduta sottostante, e verificare che la **temporizzazione di intervento coordinato STO—freno** del driver sia conforme al manuale del costruttore.
- Per gli inviluppi collaborativi di forza/velocità/potenza, i principi a doppio canale **STO / SS1** secondo IEC 61800-5-2 e gli alberi dei guasti (FTA) tipici vedi [Ingegneria della sicurezza fisica e analisi ad albero dei guasti](/docs/foundations/hardware/physical-safety-and-fault-trees#brake-drop-warning).
:::

### 7.3 Lista di controllo per la messa in tensione progressiva in quattro fasi \{#staged-power-on}

Si raccomanda di stampare questa checklist e di firmarne nuovamente ogni fase dopo qualunque modifica hardware (sostituzione della pinza, regolazione della camera, aggiornamento di URDF o driver):

| Fase | Operazioni da eseguire | Criterio di sblocco | Verifica / Firma |
| :--- | :--- | :--- | :---: |
| **Fase 0: Verifica statica a potenza spenta** | Controllare serraggi e passaggio cavi anti-impigliamento; misurare a potenza spenta `60 Ω` tra `CAN_H` e `CAN_L`; verificare cablaggio di E-Stop/STO e freni; controllare alias `udev` e l'unicità di `*_controllers.yaml` | Nessuna interferenza meccanica; collegamento fisico e file di configurazione privi di ambiguità | `[ ] ____` |
| **Fase 1: Prova a vuoto con Mock / Simulatore** | Avviare `MoveIt 2` + `ros2_control` con `mock_components/GenericSystem` o ponte di simulazione; verificare traiettorie in RViz2, mappatura nomi giunti, voci ACM non `Adjacent` e pareti virtuali | Pianificazione ed esecuzione regolari, nessuna disarticolazione/compenetrazione, log privo di errori non spiegati | `[ ] ____` |
| **Fase 2: Singolo giunto in aria a coppia e velocità ridotte** | Sgomberare l'area di lavoro e tenere a portata l'E-Stop hardware; abilitare con limite di corrente basso e fattore di velocità ridotto (es. scaling iniziale `0.1`); eseguire piccoli jog su ciascun giunto verificando regola della mano destra, segno dell'encoder, assenza di strappi in `on_activate` e risposta di E-Stop e freno | Nessuna inversione di segno, nessuno scatto all'attivazione, arresto controllato immediato con blocco del freno su E-Stop | `[ ] ____` |
| **Fase 3: Coordinamento multiasse e test di disconnessione** | Verificare a bassa velocità il moto coordinato `home → ready`; controllare errore di inseguimento e margini dai finecorsa; simulare l'interruzione dei comandi dall'host verificando `cmd_timeout` / `incoming_command_timeout` / watchdog di basso livello | Dopo l'interruzione del flusso il sistema si arresta in sicurezza come previsto; errori e contatori di bus restano stabili | `[ ] ____` |

---

## 8. Guasti ingegneristici ricorrenti e tabella di diagnostica \{#debugging}

| Sintomo osservato | Comando o file da verificare per primo | Causa frequente e rimedio |
| :--- | :--- | :--- |
| MoveIt 2 pianifica con successo ma il braccio non si muove | `ros2 control list_controllers` | `arm_controller` non è nello stato `active`, oppure il nome Action in `moveit_controllers.yaml` non coincide con il controllore reale |
| `Invalid Trajectory: start point deviates` | `ros2 topic echo /joint_states --once` | Il punto `0` della traiettoria differisce oltre soglia dall'angolo articolare reale corrente, oppure vi è ritardo/incoerenza di unità nel feedback del driver |
| `Velocity of last trajectory point of joint ... is not zero` | Verificare `ros2_controllers.yaml` e punto finale | **Su Jazzy `allow_nonzero_velocity_at_trajectory_end` è predefinito a `false`**; azzerare la velocità finale oppure impostare esplicitamente `true` solo per raccordi in streaming |
| `Unable to guess which parameter file to load` | Controllare la directory `config/` del pacchetto MoveIt | Esistono più file `*_controllers.yaml` (vedi [Lezione 10 §10.5.2](/docs/foundations/robotics-and-ros2/moveit2_basics) (attualmente in cinese)); conservare un solo file dei controllori |
| `parameter 'joint_limits.*.max_velocity' has invalid type` o assenza di accelerazione/jerk | Controllare `config/joint_limits.yaml` | Valori interi non scritti in virgola mobile (es. `1` al posto di `1.0`), oppure assenza di `has_acceleration_limits` / `has_jerk_limits` |
| Messaggio `Execution failed! No active controllers configured for group 'arm'` anche se il braccio si è mosso | `ros2 control list_controllers` + verifica del moto reale | Problema noto di log di `moveit_cpp` su Jazzy documentato nella [Lezione 10 §10.7.6](/docs/foundations/robotics-and-ros2/moveit2_basics) (attualmente in cinese); **confermare sempre prima che il controllore sia davvero attivo e la traiettoria eseguita correttamente**, senza ignorarlo ciecamente su hardware reale |
| Errori di estrapolazione TF (`extrapolation into the past/future`) o timeout anomali delle Action | `ros2 param get <node> use_sim_time` | Disallineamento di `use_sim_time` (tutto `false` su hardware reale; tutto `true` con pubblicazione continua su `/clock` in simulazione) |
| `moveit_servo` fallisce la validazione dei parametri all'avvio ed esce | Controllare `servo_parameters.yaml` | Jazzy ha sostituito `joint_limit_margin` con l'array **`joint_limit_margins`**, che deve avere lunghezza `1` o esattamente uguale ai DoF |
| Modello in RViz disarticolato o terne disallineate | `ros2 run tf2_tools view_frames` | `joint_state_broadcaster` non pubblica, nomi dei giunti non coincidenti oppure manca la pubblicazione di trasformate statiche |
| Vibrazioni, rumorosità o urti vicino ai finecorsa | Controllare `update_rate`, `response_adapters` e statistiche del bus | Parametrizzazione temporale o smoothing Ruckig assenti, `latency_timer=16`, limiti URDF più ampi di quelli fisici o guadagni di controllo troppo elevati |

---

## 9. Corsi correlati, documentazione di riferimento e perimetro di verifica \{#hands-on}

- **Percorso completo ROS 2 e MoveIt 2**: [Panoramica su fondamenti ingegneristici di ROS 2 e MoveIt 2](/docs/foundations/robotics-and-ros2/intro), [Lezione 9: Modellazione URDF](/docs/foundations/robotics-and-ros2/urdf_and_rsp) (attualmente in cinese), [Lezione 10: Basi di MoveIt 2](/docs/foundations/robotics-and-ros2/moveit2_basics) (attualmente in cinese) e [Lezione 11: Progetto pratico di simulazione con MoveIt 2](/docs/foundations/robotics-and-ros2/moveit2_project) (attualmente in cinese).
- **Bus di campo e comunicazione real-time**: [Ingegneria della sicurezza fisica e analisi ad albero dei guasti](/docs/foundations/hardware/physical-safety-and-fault-trees) (inviluppi di sicurezza collaborativi, STO/SS1, FTA ad albero dei guasti e scheda di accettazione multipiattaforma) · [Comunicazione CAN e MCU](/docs/foundations/communication/can-mcu) (attualmente in cinese) (calcolo della banda, cattura pacchetti con SocketCAN, protocollo MIT e diagnostica hardware).
- **Avvio rapido a basso costo su cablaggio reale**: [Tutorial hardware SO-101 + LeRobot](/docs/practices/robot-arm/data-collection/so101-lerobot-real) (attualmente in cinese) (riconoscimento della porta seriale, jog a basso rischio e validazione della catena di azione).
- **Teoria del controllo e trasferimento sicuro multipiattaforma**: [Inseguimento di traiettoria](/docs/foundations/controllers/trajectory-tracking), [Controllo d'impedenza e controllo di forza](/docs/foundations/controllers/impedance-force-control), [Stack di controllo ottimo e pianificazione (Pinocchio / Crocoddyl / cuRobo)](/docs/foundations/controllers/optimal-control-and-motion-gen-stack) (con matrice di scelta tra generazione del moto parallela su GPU senza collisioni e MoveIt 2 e allineamento della base temporale) e [Guida ingegneristica al deployment Sim2Real](/docs/practices/quadruped/sim2real-guide/placeholder).

:::note[Perimetro di verifica del capitolo (nota di consegna)]
Gli scheletri di codice (C++ `SystemInterface`, client Python `FollowJointTrajectory`), le configurazioni YAML (`ros2_controllers.yaml`, `servo_parameters.yaml`, `ompl_planning.yaml`, `joint_limits.yaml`) e i comandi diagnostici di questo capitolo sono stati redatti e verificati rispetto alla semantica ufficiale di ROS 2 Jazzy, MoveIt 2 e Linux `rt-tests`, **senza collegare su questa macchina alcun braccio robotico reale, interfaccia USB-CAN o kernel `PREEMPT_RT` per compilazione ed esecuzione sperimentale**. I controlli di build del sito verificano esclusivamente il rendering delle pagine, i collegamenti, gli ancoraggi e i riferimenti alle formule: prima di mettere in servizio un braccio robotico fisico è obbligatorio completare la lista di messa in tensione progressiva in quattro fasi della sezione 7 e registrare i tempi reali misurati nella sezione 6.
:::
