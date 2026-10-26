const imgLogo021 = "https://www.figma.com/api/mcp/asset/9aa0e212-d0c9-43e8-b0bf-4e3a0ecc7df4.png";
const imgEllipse22 = "https://www.figma.com/api/mcp/asset/344fa2b3-12f3-4b36-98af-79d5d6a9564e.svg";
const imgChevronDown = "https://www.figma.com/api/mcp/asset/3adaf6e4-375a-4ed3-b603-e5b487dfeb07.svg";
const imgMail = "https://www.figma.com/api/mcp/asset/5e656dd6-8160-4f3f-9363-7b9abd2bb06d.svg";
const imgLock = "https://www.figma.com/api/mcp/asset/0572a9d8-7621-471d-b3b9-5f3de627e688.svg";
const imgEye = "https://www.figma.com/api/mcp/asset/f6a0b1ac-d039-40bc-b99a-d359d8398ebb.svg";
const imgLine = "https://www.figma.com/api/mcp/asset/501875ff-423d-4834-9668-5bd19661e4fb.svg";

export default function RegistrationPage() {
  return (
    <div className="bg-[#faf8f3] relative size-full" data-node-id="357:1070" data-name="Registration Page">
      <div className="absolute bg-[#e5ede1] h-[866px] left-[626px] rounded-[30px] top-[158px] w-[523px]" data-node-id="474:255" />
      <div className="absolute left-[-141px] size-[908px] top-[521px]" data-node-id="474:251">
        <img alt="" className="absolute block inset-0 max-w-none size-full" src={imgEllipse22} />
      </div>
      <div className="absolute bg-[#faf8f3] border-b border-solid border-white content-stretch flex h-[82px] items-center justify-between left-0 px-[80px] py-[20px] top-[5.2px] w-[1440px]" data-node-id="357:1143" data-name="Header">
        <div className="h-[41.511px] relative shrink-0 w-[135.083px]" data-node-id="357:1144" data-name="Logo-02 1">
          <div className="absolute inset-0 overflow-hidden pointer-events-none">
            <img alt="" className="absolute h-[591.65%] left-[-16.74%] max-w-none top-[-144.71%] w-[145.46%]" src={imgLogo021} />
          </div>
        </div>
        <div className="content-stretch flex gap-[20px] items-center relative shrink-0" data-node-id="357:1145" data-name="NavActions">
          <div className="content-stretch flex gap-[6px] items-center relative shrink-0" data-node-id="357:1146" data-name="Language_Selector">
            <p className="[word-break:break-word] font-['Sora:Bold'] font-bold leading-[normal] relative shrink-0 text-[#1d303d] text-[14px] whitespace-nowrap" data-node-id="357:1147">
              ES
            </p>
            <div className="relative shrink-0 size-[12px]" data-node-id="357:1148" data-name="chevron-down">
              <img alt="" className="absolute block inset-0 max-w-none size-full" src={imgChevronDown} />
            </div>
          </div>
          <a className="bg-[rgba(0,0,0,0)] border-[#1cab7c] border-[1.5px] border-solid content-stretch cursor-pointer flex items-center justify-center px-[24px] py-[12px] relative rounded-[24px] shrink-0" data-node-id="357:1150" data-name="Button">
            <p className="[word-break:break-word] font-['Sora:Bold'] font-bold leading-[normal] relative shrink-0 text-[#1d303d] text-[14px] text-left whitespace-nowrap" data-node-id="357:1151">
              Iniciar sesión
            </p>
          </a>
          <div className="bg-[#1cab7c] content-stretch flex items-center justify-center px-[24px] py-[12px] relative rounded-[24px] shrink-0" data-node-id="357:1152" data-name="Button">
            <p className="[word-break:break-word] font-['Sora:Bold'] font-bold leading-[normal] relative shrink-0 text-[14px] text-white whitespace-nowrap" data-node-id="357:1153">
              Regístrate
            </p>
          </div>
        </div>
      </div>
      <div className="absolute bg-white border-[#e8e5d3] border-[1.5px] border-solid content-stretch drop-shadow-[0px_16px_20px_rgba(29,48,61,0.03)] flex flex-col gap-[32px] items-center left-[480px] p-[48px] rounded-[24px] top-[87.2px] w-[480px]" data-node-id="357:1072" data-name="login-card">
        <a className="block cursor-pointer h-[67.597px] relative shrink-0 w-[219.97px]" data-node-id="357:1073" data-name="Logo-02 1">
          <div className="absolute inset-0 overflow-hidden pointer-events-none">
            <img alt="" className="absolute h-[591.65%] left-[-16.74%] max-w-none top-[-144.71%] w-[145.46%]" src={imgLogo021} />
          </div>
        </a>
        <div className="content-stretch flex flex-col items-center relative shrink-0 w-full" data-node-id="357:1074" data-name="header-group">
          <div className="content-stretch flex flex-col items-center relative shrink-0 w-full" data-node-id="357:1075" data-name="text-stack">
            <div className="[word-break:break-word] font-['Geist:Regular'] font-normal leading-[0] relative shrink-0 text-[#4b5b66] text-[15px] text-center whitespace-nowrap" data-node-id="357:1076">
              <p className="leading-[1.5] mb-0 whitespace-pre">{`Ingresa el código que te dio tu escuela para `}</p>
              <p className="leading-[1.5] whitespace-pre">activar tu cuenta.</p>
            </div>
          </div>
        </div>
        <div className="content-stretch flex flex-col gap-[20px] items-start relative shrink-0 w-full" data-node-id="357:1077" data-name="form-fields">
          <div className="content-stretch flex flex-col gap-[8px] items-start relative shrink-0 w-full" data-node-id="357:1078" data-name="input-group-correo electrónico">
            <p className="[word-break:break-word] font-['Sora:Bold'] font-bold leading-[normal] relative shrink-0 text-[#1d303d] text-[13px] whitespace-nowrap" data-node-id="357:1079">
              Código de acceso
            </p>
            <div className="bg-white border-[#e8e5d3] border-[1.5px] border-solid content-stretch flex h-[48px] items-center px-[16px] relative rounded-[12px] shrink-0 w-full" data-node-id="357:1080" data-name="input-container">
              <p className="[word-break:break-word] flex-[1_0_0] font-['Geist:Regular'] font-normal leading-[1.5] min-w-px relative text-[#4b5b66] text-[15px]" data-node-id="357:1084">
                XXX-XXXXX
              </p>
            </div>
          </div>
          <div className="content-stretch flex flex-col items-start relative shrink-0 w-full" data-node-id="357:1085" data-name="password-container">
            <div className="content-stretch flex flex-col gap-[8px] items-start relative shrink-0 w-full" data-node-id="357:1086" data-name="input-group-contraseña">
              <p className="[word-break:break-word] font-['Sora:Bold'] font-bold leading-[normal] relative shrink-0 text-[#1d303d] text-[13px] whitespace-nowrap" data-node-id="357:1087">
                Nombre
              </p>
              <div className="bg-white border-[#e8e5d3] border-[1.5px] border-solid content-stretch flex h-[48px] items-center px-[16px] relative rounded-[12px] shrink-0 w-full" data-node-id="357:1088" data-name="input-container">
                <p className="[word-break:break-word] flex-[1_0_0] font-['Geist:Regular'] font-normal leading-[1.5] min-w-px relative text-[#4b5b66] text-[15px]" data-node-id="357:1089">
                  Tu nombre
                </p>
              </div>
            </div>
          </div>
          <div className="content-stretch flex flex-col items-start relative shrink-0 w-full" data-node-id="357:1090" data-name="password-container">
            <div className="content-stretch flex flex-col gap-[8px] items-start relative shrink-0 w-full" data-node-id="357:1091" data-name="input-group-contraseña">
              <p className="[word-break:break-word] font-['Sora:Bold'] font-bold leading-[normal] relative shrink-0 text-[#1d303d] text-[13px] whitespace-nowrap" data-node-id="357:1092">
                Apellido
              </p>
              <div className="bg-white border-[#e8e5d3] border-[1.5px] border-solid content-stretch flex h-[48px] items-center px-[16px] relative rounded-[12px] shrink-0 w-full" data-node-id="357:1093" data-name="input-container">
                <p className="[word-break:break-word] flex-[1_0_0] font-['Geist:Regular'] font-normal leading-[1.5] min-w-px relative text-[#4b5b66] text-[15px]" data-node-id="357:1094">
                  Tu apellido
                </p>
              </div>
            </div>
          </div>
        </div>
        <div className="content-stretch flex flex-col gap-[20px] items-start relative shrink-0 w-full" data-node-id="357:1095" data-name="form-fields">
          <div className="content-stretch flex flex-col gap-[8px] items-start relative shrink-0 w-full" data-node-id="357:1096" data-name="input-group-correo electrónico">
            <p className="[word-break:break-word] font-['Sora:Bold'] font-bold leading-[normal] relative shrink-0 text-[#1d303d] text-[13px] whitespace-nowrap" data-node-id="357:1097">
              Correo electrónico
            </p>
            <div className="bg-white border-[#e8e5d3] border-[1.5px] border-solid content-stretch flex gap-[12px] h-[48px] items-center px-[16px] relative rounded-[12px] shrink-0 w-full" data-node-id="357:1098" data-name="input-container">
              <div className="content-stretch flex flex-col items-center justify-center overflow-clip relative shrink-0 size-[16px]" data-node-id="357:1099" data-name="icon-container-mail">
                <div className="relative shrink-0 size-[16px]" data-node-id="357:1100" data-name="mail">
                  <img alt="" className="absolute block inset-0 max-w-none size-full" src={imgMail} />
                </div>
              </div>
              <p className="[word-break:break-word] flex-[1_0_0] font-['Geist:Regular'] font-normal leading-[1.5] min-w-px relative text-[#4b5b66] text-[15px]" data-node-id="357:1102">
                ejemplo@escuela.mx
              </p>
            </div>
          </div>
          <div className="content-stretch flex flex-col items-start relative shrink-0 w-full" data-node-id="357:1103" data-name="password-container">
            <div className="content-stretch flex flex-col gap-[8px] items-start relative shrink-0 w-full" data-node-id="357:1104" data-name="input-group-contraseña">
              <p className="[word-break:break-word] font-['Sora:Bold'] font-bold leading-[normal] relative shrink-0 text-[#1d303d] text-[13px] whitespace-nowrap" data-node-id="357:1105">
                Contraseña
              </p>
              <div className="bg-white border-[#e8e5d3] border-[1.5px] border-solid content-stretch flex gap-[12px] h-[48px] items-center px-[16px] relative rounded-[12px] shrink-0 w-full" data-node-id="357:1106" data-name="input-container">
                <div className="content-stretch flex flex-col items-center justify-center overflow-clip relative shrink-0 size-[16px]" data-node-id="357:1107" data-name="icon-container-lock">
                  <div className="relative shrink-0 size-[16px]" data-node-id="357:1108" data-name="lock">
                    <img alt="" className="absolute block inset-0 max-w-none size-full" src={imgLock} />
                  </div>
                </div>
                <p className="[word-break:break-word] flex-[1_0_0] font-['Geist:Regular'] font-normal leading-[1.5] min-w-px relative text-[#4b5b66] text-[15px]" data-node-id="357:1110">
                  ••••••••
                </p>
                <div className="content-stretch flex flex-col items-center justify-center overflow-clip relative shrink-0 size-[16px]" data-node-id="357:1111" data-name="icon-container-eye">
                  <div className="relative shrink-0 size-[16px]" data-node-id="357:1112" data-name="eye">
                    <img alt="" className="absolute block inset-0 max-w-none size-full" src={imgEye} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="content-stretch flex flex-col gap-[20px] items-center relative shrink-0 w-full" data-node-id="357:1114" data-name="cta-group">
          <div className="bg-[#1cab7c] content-stretch flex h-[48px] items-center justify-center relative rounded-[24px] shrink-0 w-full" data-node-id="357:1115" data-name="primary-button">
            <p className="[word-break:break-word] font-['Sora:Bold'] font-bold leading-[normal] relative shrink-0 text-[14px] text-white whitespace-nowrap" data-node-id="357:1116">
              Crear cuenta
            </p>
          </div>
          <div className="content-stretch flex gap-[12px] items-center relative shrink-0 w-full" data-node-id="357:1117" data-name="divider">
            <div className="flex-[1_0_0] h-0 min-w-px relative" data-node-id="357:1118" data-name="Line">
              <div className="absolute inset-[-1px_0_0_0]">
                <img alt="" className="block max-w-none size-full" src={imgLine} />
              </div>
            </div>
            <p className="[word-break:break-word] font-['Geist:Medium'] font-medium leading-[normal] relative shrink-0 text-[#4b5b66] text-[13px] whitespace-nowrap" data-node-id="357:1119">
              o
            </p>
            <div className="flex-[1_0_0] h-0 min-w-px relative" data-node-id="357:1120" data-name="Line">
              <div className="absolute inset-[-1px_0_0_0]">
                <img alt="" className="block max-w-none size-full" src={imgLine} />
              </div>
            </div>
          </div>
          <div className="[word-break:break-word] content-stretch flex gap-[6px] items-center relative shrink-0 whitespace-nowrap" data-node-id="357:1121" data-name="signup-wrapper">
            <p className="font-['Geist:Regular'] font-normal leading-[1.5] relative shrink-0 text-[#4b5b66] text-[15px]" data-node-id="357:1122">
              ¿Ya tienes una cuenta?
            </p>
            <a className="block cursor-pointer font-['Sora:Bold'] font-bold leading-[0] relative shrink-0 text-[#1cab7c] text-[14px]" data-node-id="357:1123">
              <p className="leading-[normal]">Inicia sesión</p>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
