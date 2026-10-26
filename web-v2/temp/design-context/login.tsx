const imgLogo021 = "https://www.figma.com/api/mcp/asset/826e3b35-f68b-42b0-944e-73970a267d6d.png";
const imgEllipse22 = "https://www.figma.com/api/mcp/asset/aa2e57d2-a4bb-4504-b661-e7918a90c88d.svg";
const imgChevronDown = "https://www.figma.com/api/mcp/asset/77fb4e64-b9c3-4092-a313-499f28b4398b.svg";
const imgMail = "https://www.figma.com/api/mcp/asset/d318693e-6eb5-4eb4-8e08-dabc406b6d87.svg";
const imgLock = "https://www.figma.com/api/mcp/asset/502be75e-86d0-417a-ba98-c7b19a9dfd7d.svg";
const imgEye = "https://www.figma.com/api/mcp/asset/6bd050c6-11c5-47b9-8923-3188b9a28e2f.svg";
const imgLine = "https://www.figma.com/api/mcp/asset/a892aa13-cb43-49dd-ba4a-587cf9f30c2e.svg";

export default function LoginPage() {
  return (
    <div className="bg-[#faf8f3] relative size-full" data-node-id="357:1026" data-name="login-page">
      <div className="absolute bg-[#e5ede1] h-[600px] left-[737px] rounded-[30px] top-[175px] w-[479px]" data-node-id="474:254" />
      <div className="absolute left-[-156px] size-[908px] top-[589px]" data-node-id="474:250">
        <img alt="" className="absolute block inset-0 max-w-none size-full" src={imgEllipse22} />
      </div>
      <div className="absolute bg-[#faf8f3] border-b border-solid border-white content-stretch flex h-[82px] items-center justify-between left-0 px-[80px] py-[20px] top-0 w-[1440px]" data-node-id="357:1131" data-name="Header">
        <a className="block cursor-pointer h-[41.511px] relative shrink-0 w-[135.083px]" data-node-id="357:1132" data-name="Logo-02 1">
          <div className="absolute inset-0 overflow-hidden pointer-events-none">
            <img alt="" className="absolute h-[591.65%] left-[-16.74%] max-w-none top-[-144.71%] w-[145.46%]" src={imgLogo021} />
          </div>
        </a>
        <div className="content-stretch flex gap-[20px] items-center relative shrink-0" data-node-id="357:1133" data-name="NavActions">
          <div className="content-stretch flex gap-[6px] items-center relative shrink-0" data-node-id="357:1134" data-name="Language_Selector">
            <p className="[word-break:break-word] font-['Sora:Bold'] font-bold leading-[normal] relative shrink-0 text-[#1d303d] text-[14px] whitespace-nowrap" data-node-id="357:1135">
              ES
            </p>
            <div className="relative shrink-0 size-[12px]" data-node-id="357:1136" data-name="chevron-down">
              <img alt="" className="absolute block inset-0 max-w-none size-full" src={imgChevronDown} />
            </div>
          </div>
          <div className="bg-[rgba(0,0,0,0)] border-[#1cab7c] border-[1.5px] border-solid content-stretch flex items-center justify-center px-[24px] py-[12px] relative rounded-[24px] shrink-0" data-node-id="357:1138" data-name="Button">
            <p className="[word-break:break-word] font-['Sora:Bold'] font-bold leading-[normal] relative shrink-0 text-[#1d303d] text-[14px] whitespace-nowrap" data-node-id="357:1139">
              Iniciar sesión
            </p>
          </div>
          <a className="bg-[#1cab7c] content-stretch cursor-pointer flex items-center justify-center px-[24px] py-[12px] relative rounded-[24px] shrink-0" data-node-id="357:1140" data-name="Button">
            <p className="[word-break:break-word] font-['Sora:Bold'] font-bold leading-[normal] relative shrink-0 text-[14px] text-left text-white whitespace-nowrap" data-node-id="357:1141">
              Regístrate
            </p>
          </a>
        </div>
      </div>
      <div className="absolute bg-white border-[#e8e5d3] border-[1.5px] border-solid content-stretch drop-shadow-[0px_16px_20px_rgba(29,48,61,0.03)] flex flex-col gap-[32px] items-center left-[480px] p-[48px] rounded-[24px] top-[211.2px] w-[480px]" data-node-id="357:1029" data-name="login-card">
        <a className="block cursor-pointer h-[67.597px] relative shrink-0 w-[219.97px]" data-node-id="357:1030" data-name="Logo-02 1">
          <div className="absolute inset-0 overflow-hidden pointer-events-none">
            <img alt="" className="absolute h-[591.65%] left-[-16.74%] max-w-none top-[-144.71%] w-[145.46%]" src={imgLogo021} />
          </div>
        </a>
        <div className="content-stretch flex flex-col items-center relative shrink-0 w-full" data-node-id="357:1031" data-name="header-group">
          <div className="[word-break:break-word] content-stretch flex flex-col gap-[6px] items-center relative shrink-0 text-center w-full whitespace-nowrap" data-node-id="357:1032" data-name="text-stack">
            <p className="font-['Sora:ExtraBold'] font-extrabold leading-[1.2] relative shrink-0 text-[#1d303d] text-[24px]" data-node-id="357:1033">
              Iniciar sesión
            </p>
            <p className="font-['Geist:Regular'] font-normal leading-[1.5] relative shrink-0 text-[#4b5b66] text-[15px]" data-node-id="357:1034">
              Alineado con la SEP para tu escuela
            </p>
          </div>
        </div>
        <div className="content-stretch flex flex-col gap-[20px] items-start relative shrink-0 w-full" data-node-id="357:1035" data-name="form-fields">
          <div className="content-stretch flex flex-col gap-[8px] items-start relative shrink-0 w-full" data-node-id="357:1036" data-name="input-group-correo electrónico">
            <p className="[word-break:break-word] font-['Sora:Bold'] font-bold leading-[normal] relative shrink-0 text-[#1d303d] text-[13px] whitespace-nowrap" data-node-id="357:1037">
              Correo electrónico
            </p>
            <div className="bg-white border-[#e8e5d3] border-[1.5px] border-solid content-stretch flex gap-[12px] h-[48px] items-center px-[16px] relative rounded-[12px] shrink-0 w-full" data-node-id="357:1038" data-name="input-container">
              <div className="content-stretch flex flex-col items-center justify-center overflow-clip relative shrink-0 size-[16px]" data-node-id="357:1039" data-name="icon-container-mail">
                <div className="relative shrink-0 size-[16px]" data-node-id="357:1040" data-name="mail">
                  <img alt="" className="absolute block inset-0 max-w-none size-full" src={imgMail} />
                </div>
              </div>
              <p className="[word-break:break-word] flex-[1_0_0] font-['Geist:Regular'] font-normal leading-[1.5] min-w-px relative text-[#4b5b66] text-[15px]" data-node-id="357:1042">
                ejemplo@escuela.mx
              </p>
            </div>
          </div>
          <div className="content-stretch flex flex-col gap-[8px] items-start relative shrink-0 w-full" data-node-id="357:1043" data-name="password-container">
            <div className="content-stretch flex flex-col gap-[8px] items-start relative shrink-0 w-full" data-node-id="357:1044" data-name="input-group-contraseña">
              <p className="[word-break:break-word] font-['Sora:Bold'] font-bold leading-[normal] relative shrink-0 text-[#1d303d] text-[13px] whitespace-nowrap" data-node-id="357:1045">
                Contraseña
              </p>
              <div className="bg-white border-[#e8e5d3] border-[1.5px] border-solid content-stretch flex gap-[12px] h-[48px] items-center px-[16px] relative rounded-[12px] shrink-0 w-full" data-node-id="357:1046" data-name="input-container">
                <div className="content-stretch flex flex-col items-center justify-center overflow-clip relative shrink-0 size-[16px]" data-node-id="357:1047" data-name="icon-container-lock">
                  <div className="relative shrink-0 size-[16px]" data-node-id="357:1048" data-name="lock">
                    <img alt="" className="absolute block inset-0 max-w-none size-full" src={imgLock} />
                  </div>
                </div>
                <p className="[word-break:break-word] flex-[1_0_0] font-['Geist:Regular'] font-normal leading-[1.5] min-w-px relative text-[#4b5b66] text-[15px]" data-node-id="357:1050">
                  ••••••••
                </p>
                <div className="content-stretch flex flex-col items-center justify-center overflow-clip relative shrink-0 size-[16px]" data-node-id="357:1051" data-name="icon-container-eye">
                  <div className="relative shrink-0 size-[16px]" data-node-id="357:1052" data-name="eye">
                    <img alt="" className="absolute block inset-0 max-w-none size-full" src={imgEye} />
                  </div>
                </div>
              </div>
            </div>
            <div className="content-stretch flex items-start justify-end relative shrink-0 w-full" data-node-id="357:1054" data-name="forgot-pwd-wrapper">
              <p className="[word-break:break-word] font-['Geist:Medium'] font-medium leading-[normal] relative shrink-0 text-[#1cab7c] text-[13px] whitespace-nowrap" data-node-id="357:1055">
                ¿Olvidaste tu contraseña?
              </p>
            </div>
          </div>
        </div>
        <div className="content-stretch flex flex-col gap-[20px] items-center relative shrink-0 w-full" data-node-id="357:1056" data-name="cta-group">
          <a className="bg-[#1cab7c] content-stretch cursor-pointer flex h-[48px] items-center justify-center relative rounded-[24px] shrink-0 w-full" data-node-id="357:1057" data-name="primary-button">
            <p className="[word-break:break-word] font-['Sora:Bold'] font-bold leading-[normal] relative shrink-0 text-[14px] text-left text-white whitespace-nowrap" data-node-id="357:1058">
              Entrar a mi aula
            </p>
          </a>
          <div className="content-stretch flex gap-[12px] items-center relative shrink-0 w-full" data-node-id="357:1059" data-name="divider">
            <div className="flex-[1_0_0] h-0 min-w-px relative" data-node-id="357:1060" data-name="Line">
              <div className="absolute inset-[-1px_0_0_0]">
                <img alt="" className="block max-w-none size-full" src={imgLine} />
              </div>
            </div>
            <p className="[word-break:break-word] font-['Geist:Medium'] font-medium leading-[normal] relative shrink-0 text-[#4b5b66] text-[13px] whitespace-nowrap" data-node-id="357:1061">
              o
            </p>
            <div className="flex-[1_0_0] h-0 min-w-px relative" data-node-id="357:1062" data-name="Line">
              <div className="absolute inset-[-1px_0_0_0]">
                <img alt="" className="block max-w-none size-full" src={imgLine} />
              </div>
            </div>
          </div>
          <div className="[word-break:break-word] content-stretch flex gap-[6px] items-center relative shrink-0 whitespace-nowrap" data-node-id="357:1063" data-name="signup-wrapper">
            <p className="font-['Geist:Regular'] font-normal leading-[1.5] relative shrink-0 text-[#4b5b66] text-[15px]" data-node-id="357:1064">
              ¿No tienes una cuenta?
            </p>
            <a className="block cursor-pointer font-['Sora:Bold'] font-bold leading-[0] relative shrink-0 text-[#1cab7c] text-[14px]" data-node-id="357:1065">
              <p className="leading-[normal]">Regístrate gratis</p>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
