import {layoutHierarchy} from './mindmap-hierarchy.mjs';
export const AI_MAP_ID='ai-technology-map-v1';
// User-provided taxonomy. Category nodes are navigation; nodeType distinguishes concepts.
const group=(name,children,type='category')=>({name,children,type});
const items=(text,type='algorithm')=>text.split('|').map(name=>({name,type}));
const G=group,I=items;
const taxonomy=[
G('학습 방식 (Learning Paradigms)',[
 G('지도학습 (Supervised Learning)',[
 G('회귀 (Regression)',I('Linear Regression|Ridge / Lasso|Random Forest Regression|SVR|XGBoost|Neural Network Regression')),
 G('분류 (Classification)',I('Logistic Regression|Decision Tree|Random Forest|SVM|KNN|XGBoost|Neural Network Classification'))]),
 G('비지도학습 (Unsupervised Learning)',[
 G('군집화 (Clustering)',I('K-means|DBSCAN|Hierarchical Clustering|Gaussian Mixture Model')),
 G('차원 축소 (Dimensionality Reduction)',I('PCA|t-SNE|UMAP|ICA')),
 G('이상 탐지 (Anomaly Detection)',I('Isolation Forest|Local Outlier Factor|One-Class SVM'))]),
 G('자기지도학습 (Self-Supervised Learning)',I('Contrastive Learning|Masked Autoencoder|Next-token Prediction|SimCLR|BYOL','learning-method')),
 G('준지도학습 (Semi-Supervised Learning)',I('Pseudo Labeling|Consistency Regularization|Label Propagation|FixMatch','learning-method')),
 G('강화학습 (Reinforcement Learning)',I('가치 기반|정책 기반|Actor-Critic|모델 기반|Offline RL|Multi-Agent RL','learning-method'))]),
G('강화학습 알고리즘 (RL Algorithms)',[
 G('가치 기반 (Value-Based)',I('Q-Learning|SARSA|DQN|Double DQN|Dueling DQN|Rainbow DQN')),
 G('정책 경사 (Policy Gradient)',I('REINFORCE|Vanilla Policy Gradient')),
 G('Actor-Critic',[
 G('On-Policy',I('A2C|A3C|PPO|TRPO')),
 G('Off-Policy',I('DDPG|TD3|SAC'))]),
 G('모델 기반 (Model-Based RL)',I('Dyna-Q|PETS|MBPO|Dreamer|MuZero')),
 G('기타 강화학습',[
 ...I('Inverse Reinforcement Learning'),G('Offline RL',I('CQL|IQL')),G('Multi-Agent RL',I('MADDPG|MAPPO|QMIX'))]),
 G('관련 학습 기술 — RL 자체와 구분',I('Behavioral Cloning|Imitation Learning','related-learning'))]),
G('탐색 및 최적화 (Search & Optimization)',[
 G('진화 알고리즘 (Evolutionary Algorithms)',I('Genetic Algorithm (GA)|Genetic Programming (GP)|Differential Evolution (DE)|Evolution Strategies (ES)|NSGA-II|NSGA-III')),
 G('확률분포 기반 최적화',I('Cross-Entropy Method (CEM)|Covariance Matrix Adaptation Evolution Strategy (CMA-ES)|Estimation of Distribution Algorithms (EDA)')),
 G('군집 기반 최적화',I('Particle Swarm Optimization (PSO)|Ant Colony Optimization (ACO)')),
 G('경사 기반 최적화',I('Gradient Descent|SGD|Momentum|Adam|AdamW|L-BFGS')),
 G('기타 최적화',I('Bayesian Optimization|Simulated Annealing|Random Search|Grid Search|Nelder-Mead'))]),
G('딥러닝 및 모델 구조 (Deep Learning Architectures)',[
 G('기본 신경망',I('Perceptron|MLP|Feedforward Neural Network','architecture')),
 G('합성곱 신경망',I('CNN|ResNet|U-Net|EfficientNet','architecture')),
 G('순환 신경망',I('RNN|LSTM|GRU','architecture')),
 G('Attention 기반',[...I('Attention Mechanism','technique'),...I('Transformer|Vision Transformer (ViT)','architecture')]),
 G('그래프 신경망',I('GNN|GCN|Graph Attention Network (GAT)|Message Passing Neural Network (MPNN)','architecture')),
 G('기타 구조',I('Autoencoder|Variational Autoencoder (VAE)|Neural ODE|Mixture of Experts (MoE)','architecture'))]),
G('생성형 AI (Generative AI)',[
 G('언어 모델',[...I('Large Language Model (LLM)','model-class'),...I('GPT 계열|Qwen 계열|Llama 계열|Mistral 계열','model-family')]),
 G('이미지 및 영상 생성',[...I('Diffusion Model|GAN|VAE','model-class'),...I('Flow Matching','learning-method')]),
 G('생성형 AI 관련 기술',[...I('Prompt Engineering|Retrieval-Augmented Generation (RAG)','application-technique'),...I('Fine-tuning|LoRA / QLoRA|Knowledge Distillation','learning-method'),...I('Quantization','technique')])]),
G('물리 기반 AI 및 Engineering AI',[
 G('Physics-Informed AI',I('Physics-Informed Neural Network (PINN)|Physics-Informed Deep Learning|Physics-Constrained Learning','learning-method')),
 G('Neural Operator',I('Fourier Neural Operator (FNO)|DeepONet|Graph Neural Operator|Transformer 기반 Operator Learning','architecture')),
 G('Surrogate Modeling',[...I('Response Surface Methodology|Gaussian Process Regression|Deep Neural Network Surrogate','modeling-method'),...I('Reduced Order Model (ROM)|Proper Orthogonal Decomposition (POD)','reduction-method')]),
 G('Simulation + AI',I('FEM Surrogate|CFD Surrogate|구조 응력 예측|변형 예측|충돌 응답 예측|진동 특성 예측|Mesh 자동 생성|Simulation 자동화','application')),
 G('관련 플랫폼',I('NVIDIA PhysicsNeMo|Ansys SimAI|PyTorch|TensorFlow','platform'))]),
G('로봇 및 자율제어 AI',[
 G('로봇 학습',I('Reinforcement Learning|Imitation Learning|Behavior Cloning|Learning from Demonstration','learning-method')),
 G('제어 알고리즘',I('PID|LQR|Model Predictive Control (MPC)|Reinforcement Learning Control','control-method')),
 G('로봇 인식',I('Computer Vision|Object Detection|Pose Estimation|SLAM|Sensor Fusion','technique')),
 G('로봇 활용',I('로봇팔 제어|물체 파지 및 이동|사족보행 로봇|휴머노이드|자율주행|경로 계획','application'))]),
G('AI 에이전트 및 자율형 AI 시스템',[
 G('AI Agent',I('LLM Agent|Tool-Using Agent|Planning Agent|Autonomous Agent','agent-type')),
 G('Multi-Agent',I('Multi-Agent Collaboration|Role-Based Agent|Supervisor Agent|Hierarchical Agent','system-pattern')),
 G('지식 및 기억',I('RAG|Vector Database|Knowledge Graph|Long-Term Memory','technique')),
 G('워크플로',I('Sequential Workflow|Parallel Workflow|Agent Orchestration|Human-in-the-Loop','workflow')),
 G('응용',I('AI 가상회사|AI 전문가 비서|자동 코딩 에이전트|업무 자동화|자율 연구 에이전트','application'))]),
G('규칙 기반 및 기호 AI',[
 G('기호 추론',I('Expert System|Rule-Based System|Knowledge Representation|Logical Reasoning','technique')),
 G('탐색 및 계획',I('A* Search|Constraint Satisfaction|Automated Planning','technique'))])
];
export function createAITechnologyMap(){
 const map={version:1,id:AI_MAP_ID,title:'AI 기술 체계도',englishTitle:'AI Technology Map',nodes:[],edges:[],collapsedIds:[],layoutMode:'hierarchical',relations:[],seedVersion:1};let serial=0;
 function add(entry,parent,color,depth){const id='ai-tech-'+String(serial++).padStart(3,'0');const n={id,text:entry.name,notes:'',nodeType:entry.type,descriptionStatus:'unwritten',color,x:0,y:0,width:depth===0?280:depth===1?270:240};map.nodes.push(n);if(parent)map.edges.push([parent,id]);if(entry.children?.length){if(depth>0)map.collapsedIds.push(id);for(const child of entry.children)add(child,id,color,depth+1);}return id;}
 const root=add({name:'Artificial Intelligence (AI)',type:'domain'},null,0,0);taxonomy.forEach((entry,i)=>add(entry,root,i%5,1));layoutHierarchy(map);return map;
}
