# 🛡️ SentinelHash
### Real-Time Video Integrity Monitoring & Tamper Detection System

**Securing Digital Video Evidence Through Cryptographic Hash Chaining**

![Technology](https://img.shields.io/badge/Technology-React%20%7C%20TypeScript-blue)
![Security](https://img.shields.io/badge/Security-SHA--256-green)
![Domain](https://img.shields.io/badge/Domain-Cybersecurity-red)

## 📌 Overview

SentinelHash is a video integrity monitoring application designed to identify potential unauthorized modifications in digital video content.

The system applies SHA-256 cryptographic hashing and hash chaining to captured video frames, establishing a tamper-evident sequence of cryptographic records.

Each captured frame is processed to generate a cryptographic hash. The hash is then linked with the preceding frame's hash, creating a sequential chain that can be used to verify the consistency of the recorded video data.

SentinelHash provides an interactive dashboard for video capture, frame inspection, cryptographic verification, hash-chain visualization, and forensic analysis.

## 🎯 Problem Statement

Digital video recordings are increasingly used in surveillance, security monitoring, investigations, and other applications where evidence integrity is important.

However, video content can be modified through frame replacement, deletion, or manipulation, potentially compromising the reliability of digital evidence.

SentinelHash addresses this challenge by introducing a cryptographic integrity verification mechanism that helps identify inconsistencies in captured video frames.

## ✨ Key Features

- **Video Frame Capture:** Captures frames from video streams using browser-based media APIs.
- **SHA-256 Hash Generation:** Generates cryptographic hashes for captured frames.
- **Hash Chaining:** Establishes sequential relationships between frame hashes.
- **Integrity Verification:** Checks frame data against recorded cryptographic hashes.
- **Frame Inspection:** Provides detailed inspection of individual captured frames.
- **Hash-Chain Visualization:** Displays the relationship between sequential cryptographic records.
- **Forensic Analysis:** Provides an interface for examining video integrity information.
- **Timeline Monitoring:** Presents captured frame information chronologically.
- **Data Export:** Supports exporting integrity-related information for further inspection.

## 🛠️ Technology Stack

| Technology | Purpose |
|---|---|
| React.js | Component-based user interface |
| TypeScript | Type-safe development |
| Vite | Development server and build tooling |
| Tailwind CSS | UI styling |
| Web Crypto API | SHA-256 cryptographic hashing |
| MediaDevices API | Camera and video stream access |
| HTML Canvas API | Video frame extraction |
| Lucide React | Interface icons |

## ⚙️ System Architecture

SentinelHash follows a modular, component-based frontend architecture.

### Core Components

| Component | Responsibility |
|---|---|
| VideoPanel | Video stream interaction and capture |
| FrameInspector | Individual frame inspection |
| ChainView | Cryptographic hash-chain visualization |
| VerifyPanel | Integrity verification interface |
| ForensicsPanel | Forensic information and analysis |
| SecurityPanel | Security-related information |
| Timeline | Chronological frame representation |
| StatsBar | Capture statistics |
| AiPanel | AI-related interface |

## 🔄 Working Methodology

### 1. Video Acquisition
The application accesses a video stream through the browser's MediaDevices API.

### 2. Frame Extraction
The HTML Canvas API extracts individual frames from the video stream for processing.

### 3. Cryptographic Hash Generation
Each extracted frame is processed using SHA-256 through the Web Crypto API.

### 4. Hash Chaining
The generated frame hashes are linked sequentially. Each subsequent hash incorporates the previous hash, establishing a cryptographic relationship between consecutive records.

### 5. Integrity Verification
The system recomputes and compares the relevant hashes to identify inconsistencies that may indicate modifications to recorded frame data.

### 6. Forensic Visualization
The application presents frame information, hash relationships, and verification results through an interactive dashboard.

## 📂 Project Structure

```text
SentinelHash/
│
├── project/
│   ├── public/
│   ├── src/
│   │   ├── components/
│   │   │   ├── AiPanel.tsx
│   │   │   ├── ChainView.tsx
│   │   │   ├── ForensicsPanel.tsx
│   │   │   ├── FrameInspector.tsx
│   │   │   ├── SecurityPanel.tsx
│   │   │   ├── StatsBar.tsx
│   │   │   ├── Timeline.tsx
│   │   │   ├── VerifyPanel.tsx
│   │   │   └── VideoPanel.tsx
│   │   └── ...
│   ├── package.json
│   └── index.html
│
└── README.md
```

## 🚀 Installation and Execution

### Prerequisites
- Node.js
- npm
- A modern browser supporting the Web Crypto API
- Camera access when using live video capture

### Clone the Repository

```bash
git clone https://github.com/hemak5151/SentinelHash.git
```

### Navigate to the Application

```bash
cd SentinelHash/project
```

### Install Dependencies

```bash
npm install
```

### Start the Development Server

```bash
npm run dev
```

Open the localhost URL displayed in the terminal.

## 🔐 Security Considerations

- SHA-256 provides cryptographic hashing for frame data.
- Hash chaining helps identify changes relative to previously recorded hash information.
- Verification depends on the integrity and trustworthiness of the original hash records.
- Hashing alone does not establish the authenticity of the original recording device or prevent an attacker from replacing both video data and its hash records.

## 🌍 Potential Applications

- Digital video evidence integrity monitoring.
- Surveillance video verification.
- Digital forensic investigation support.
- Security monitoring systems.
- Video recording audit mechanisms.

## 🔮 Future Enhancements

- AI-based deepfake and video manipulation detection.
- Digital signatures for stronger authenticity verification.
- Secure cloud storage of video integrity records.
- Advanced forensic reporting and audit trails.
- Integration with external surveillance systems.

## 🎓 Learning Outcomes

Through SentinelHash, the project explores:
- Practical applications of cryptographic hashing.
- SHA-256 and hash-chain implementation.
- Browser-based video processing.
- React and TypeScript application architecture.
- Digital forensics and video integrity verification.

## 👩‍💻 Developer

**Hema K**

GitHub: [hemak5151](https://github.com/hemak5151)

---

**SentinelHash – Building Trust in Digital Video Evidence.**